import { env } from "cloudflare:workers";
import { McpServer } from "@modelcontextprotocol/server";
import { getMcpAuthContext } from "agents/mcp/server";
import { z } from "zod";
import { withTenantDatabase } from "./db";
import { parseOrdersCsv, MAX_IMPORT_ROWS, MAX_IMPORT_CSV_BYTES } from "./order-import-csv";
import { tenantEnvelope } from "./tenant";
import type { TenantContext } from "./types";

const CSV_LIMIT = MAX_IMPORT_CSV_BYTES;
const ROWS_PER_MESSAGE = 50;
const MAX_QUEUE_MESSAGE_BYTES = 120_000;
const MAX_SEND_BATCH_BYTES = 240_000;

function identity(): TenantContext {
  const user = getMcpAuthContext()?.props as TenantContext | undefined;
  if (!user?.userId || !user.orgId) {
    throw new Error("Missing verified GearStock identity.");
  }
  return user;
}

function failure(message: string, data: Record<string, unknown>) {
  return {
    isError: true,
    content: [{ type: "text" as const, text: message }],
    structuredContent: data,
  };
}

function buildQueueMessages(
  rows: ReturnType<typeof parseOrdersCsv>,
  tenant: ReturnType<typeof tenantEnvelope>,
  importId: string,
): Array<{ body: { tenant: ReturnType<typeof tenantEnvelope>; importId: string; rows: typeof rows } }> {
  const messages: Array<{
    body: { tenant: ReturnType<typeof tenantEnvelope>; importId: string; rows: typeof rows };
  }> = [];
  let current: typeof rows = [];

  for (const row of rows) {
    const candidate = [...current, row];
    const body = { tenant, importId, rows: candidate };
    const bytes = new TextEncoder().encode(JSON.stringify(body)).byteLength + 128;
    if (bytes > MAX_QUEUE_MESSAGE_BYTES) {
      if (current.length === 0) {
        throw new Error("A CSV row is too large to fit in a Cloudflare Queue message.");
      }
      messages.push({ body: { tenant, importId, rows: current } });
      current = [row];
      const singleBytes = new TextEncoder().encode(
        JSON.stringify({ tenant, importId, rows: current }),
      ).byteLength + 128;
      if (singleBytes > MAX_QUEUE_MESSAGE_BYTES) {
        throw new Error("A CSV row is too large to fit in a Cloudflare Queue message.");
      }
    } else {
      current = candidate;
    }

    if (current.length >= ROWS_PER_MESSAGE) {
      messages.push({ body: { tenant, importId, rows: current } });
      current = [];
    }
  }

  if (current.length > 0) {
    messages.push({ body: { tenant, importId, rows: current } });
  }

  if (messages.length > 100) {
    throw new Error("This import would require more than 100 Queue messages. Split the CSV into smaller imports.");
  }
  const batchBytes = messages.reduce(
    (sum, message) =>
      sum + new TextEncoder().encode(JSON.stringify(message.body)).byteLength + 128,
    0,
  );
  if (batchBytes > MAX_SEND_BATCH_BYTES) {
    throw new Error("The encoded CSV is too large for one Cloudflare Queue sendBatch call. Split the CSV into smaller imports.");
  }
  return messages;
}

export function registerOrderImportTools(server: McpServer): void {
  server.registerTool(
    "bulk_import_orders",
    {
      title: "Import orders from a CSV",
      description:
        "Start a background import of up to 5,000 one-line orders from CSV text. Each row must reference an existing customer and product in the selected company. The tool returns an import ID immediately; use get_import_status to check progress and row failures. Each CSV row creates one sales order and one order line. Do not repeat a file just because the queue is still processing.",
      inputSchema: z.object({ csv: z.string().min(1).max(CSV_LIMIT) }),
      outputSchema: z.object({
        importId: z.string().uuid(),
        totalRows: z.number().int(),
        status: z.enum(["queued", "queue_failed"]),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ csv }) => {
      const user = identity();
      try {
        const rows = parseOrdersCsv(csv);
        if (user.role !== "owner" && user.role !== "admin") {
          return failure("FORBIDDEN: only company owners and admins may import orders.", {
            importId: "",
            totalRows: rows.length,
            status: "rejected",
          });
        }
        if (rows.length > MAX_IMPORT_ROWS) {
          return failure("The import contains too many rows.", {
            importId: "",
            totalRows: 0,
            status: "rejected",
          });
        }

        const importId = crypto.randomUUID();
        const messages = buildQueueMessages(rows, tenantEnvelope(user), importId);
        await withTenantDatabase(user, async (client) => {
          await client.query(
            "INSERT INTO public.order_imports (org_id,import_id,started_by,status,total_rows,processed_rows,imported_rows,failed_rows) VALUES ($1,$2,$3,'queued',$4,0,0,0)",
            [user.orgId, importId, user.userId, rows.length],
          );
        });

        try {
          await env.ORDER_IMPORTS.sendBatch(messages);
        } catch (error) {
          const reason = "Queue submission failed; start a new import after checking the queue configuration.";
          await withTenantDatabase(user, async (client) => {
            await client.query(
              "UPDATE public.order_imports SET status='queue_failed',failure_reason=$3,updated_at=now() WHERE org_id=$1 AND import_id=$2",
              [user.orgId, importId, reason],
            );
          });
          console.error("Order import queue submission failed", {
            importId,
            errorType: error instanceof Error ? error.name : "unknown",
          });
          return failure(reason, {
            importId,
            totalRows: rows.length,
            status: "queue_failed",
          });
        }

        return {
          content: [
            {
              type: "text",
              text:
                "Queued " +
                rows.length +
                " order row(s). Import ID: " +
                importId +
                ". Check status with get_import_status.",
            },
          ],
          structuredContent: {
            importId,
            totalRows: rows.length,
            status: "queued" as const,
          },
        };
      } catch (error) {
        return failure(
          "CSV import was not queued: " +
            (error instanceof Error ? error.message : "invalid CSV"),
          { importId: "", totalRows: 0, status: "rejected" },
        );
      }
    },
  );

  server.registerTool(
    "get_import_status",
    {
      title: "Check order import status",
      description:
        "Return progress and a short list of failed CSV rows for an import started by you in your selected company. Import IDs are not credentials; both company and starter are checked by the database.",
      inputSchema: z.object({ importId: z.string().uuid() }),
      outputSchema: z.object({
        importId: z.string().uuid(),
        status: z.string(),
        totalRows: z.number().int(),
        processedRows: z.number().int(),
        importedRows: z.number().int(),
        failedRows: z.number().int(),
        finished: z.boolean(),
        failureReason: z.string().nullable(),
        failures: z.array(
          z.object({
            rowNumber: z.number().int(),
            orderId: z.string().nullable(),
            reason: z.string(),
          }),
        ),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ importId }) => {
      const user = identity();
      try {
        const result = await withTenantDatabase(user, async (client) => {
          const imported = await client.query(
            "SELECT import_id,status,total_rows,processed_rows,imported_rows,failed_rows,failure_reason FROM public.order_imports WHERE org_id=$1 AND import_id=$2 AND started_by=$3",
            [user.orgId, importId, user.userId],
          );
          if (!imported.rowCount) return null;
          const rows = await client.query(
            "SELECT row_number,order_id,error_reason FROM public.order_import_rows WHERE org_id=$1 AND import_id=$2 AND status='failed' ORDER BY row_number LIMIT 10",
            [user.orgId, importId],
          );
          return { summary: imported.rows[0], failures: rows.rows };
        });

        if (!result) {
          return failure("That import was not found among the imports you started in your selected company.", {
            importId,
            status: "not_found",
            totalRows: 0,
            processedRows: 0,
            importedRows: 0,
            failedRows: 0,
            finished: true,
            failureReason: null,
            failures: [],
          });
        }

        const row = result.summary;
        const status = String(row.status);
        const finished = [
          "completed",
          "completed_with_errors",
          "refused",
          "failed",
          "queue_failed",
        ].includes(status);
        const data = {
          importId: String(row.import_id),
          status,
          totalRows: Number(row.total_rows),
          processedRows: Number(row.processed_rows),
          importedRows: Number(row.imported_rows),
          failedRows: Number(row.failed_rows),
          finished,
          failureReason: row.failure_reason ? String(row.failure_reason) : null,
          failures: result.failures.map((item) => ({
            rowNumber: Number(item.row_number),
            orderId: item.order_id ? String(item.order_id) : null,
            reason: String(item.error_reason),
          })),
        };
        return {
          content: [
            {
              type: "text",
              text:
                "Import " +
                data.status +
                ": " +
                data.processedRows +
                "/" +
                data.totalRows +
                " rows processed; " +
                data.importedRows +
                " imported; " +
                data.failedRows +
                " failed." +
                (data.failures.length
                  ? " First failures: " +
                    data.failures
                      .map((item) => "row " + item.rowNumber + ": " + item.reason)
                      .join("; ")
                  : ""),
            },
          ],
          structuredContent: data,
        };
      } catch (error) {
        return failure(
          "Could not read import status: " +
            (error instanceof Error ? error.message : "database error"),
          {
            importId,
            status: "error",
            totalRows: 0,
            processedRows: 0,
            importedRows: 0,
            failedRows: 0,
            finished: false,
            failureReason: null,
            failures: [],
          },
        );
      }
    },
  );
}
