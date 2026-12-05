import { withTenantDatabase } from "./db";
import type { Env, OrderImportMessage, TenantContext, TenantEnvelope } from "./types";
import { validateOrderImportRow } from "./order-import-csv";
import { assertCompanyPlanAllowsWork } from "./billing";

export function validEnvelope(value: unknown): value is TenantEnvelope {
  if (typeof value !== "object" || value === null) return false;
  const input = value as Record<string, unknown>;
  return (
    typeof input.orgId === "string" &&
    input.orgId.length > 0 &&
    input.orgId.length <= 128 &&
    typeof input.userId === "string" &&
    input.userId.length > 0 &&
    input.userId.length <= 128 &&
    typeof input.requestId === "string" &&
    input.requestId.length > 0 &&
    input.requestId.length <= 128
  );
}

export function validMessage(value: unknown): value is OrderImportMessage {
  if (typeof value !== "object" || value === null) return false;
  const input = value as Record<string, unknown>;
  return (
    validEnvelope(input.tenant) &&
    typeof input.importId === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.importId) &&
    Array.isArray(input.rows) &&
    input.rows.length > 0 &&
    input.rows.length <= 50 &&
    input.rows.every((row) => {
      if (typeof row !== "object" || row === null) return false;
      const item = row as Record<string, unknown>;
      return (
        Number.isSafeInteger(item.rowNumber) &&
        Number(item.rowNumber) >= 2 &&
        Array.isArray(item.values) &&
        item.values.length <= 20 &&
        item.values.every((field) => typeof field === "string" && field.length <= 500)
      );
    })
  );
}

export function canImportOrders(role: string | null | undefined): boolean {
  return role === "owner" || role === "admin";
}

async function loadCurrentAuthority(
  workerEnv: Env,
  envelope: TenantEnvelope,
): Promise<{ context: TenantContext; authorized: boolean }> {
  const member = await workerEnv.AUTH_DB.prepare(
    'SELECT role FROM member WHERE "organizationId"=?1 AND "userId"=?2 LIMIT 1',
  )
    .bind(envelope.orgId, envelope.userId)
    .first<{ role: string }>();

  const tier = await workerEnv.AUTH_DB.prepare(
    "SELECT tier FROM gearstock_tenant_tiers WHERE org_id=?1",
  )
    .bind(envelope.orgId)
    .first<{ tier: string }>();

  const role = member?.role === "owner" || member?.role === "admin" ? member.role : "member";
  const context: TenantContext = {
    userId: envelope.userId,
    orgId: envelope.orgId,
    role,
    tier: tier?.tier === "enterprise" ? "enterprise" : "shared",
    requestId: envelope.requestId,
  };
  return { context, authorized: canImportOrders(member?.role) };
}

async function updateImportCounters(
  client: import("pg").Client,
  orgId: string,
  importId: string,
): Promise<void> {
  const counts = await client.query(
    "SELECT count(*) FILTER (WHERE status IN ('imported','failed'))::int AS processed, count(*) FILTER (WHERE status='imported')::int AS imported, count(*) FILTER (WHERE status='failed')::int AS failed FROM public.order_import_rows WHERE org_id=$1 AND import_id=$2",
    [orgId, importId],
  );
  const row = counts.rows[0] as { processed: number; imported: number; failed: number };
  const summary = await client.query(
    "SELECT total_rows FROM public.order_imports WHERE org_id=$1 AND import_id=$2",
    [orgId, importId],
  );
  if (!summary.rowCount) return;
  const total = Number(summary.rows[0].total_rows);
  const processed = Number(row.processed);
  const imported = Number(row.imported);
  const failed = Number(row.failed);
  const status =
    processed >= total
      ? failed > 0
        ? "completed_with_errors"
        : "completed"
      : "processing";
  await client.query(
    "UPDATE public.order_imports SET status=$3,processed_rows=$4,imported_rows=$5,failed_rows=$6,updated_at=now() WHERE org_id=$1 AND import_id=$2 AND status NOT IN ('refused','queue_failed')",
    [orgId, importId, status, processed, imported, failed],
  );
}

async function markImportRefused(
  context: TenantContext,
  importId: string,
  reason: string,
): Promise<void> {
  await withTenantDatabase(context, async (client) => {
    await client.query(
      "UPDATE public.order_imports SET status='refused',processed_rows=total_rows,failed_rows=GREATEST(total_rows-imported_rows,0),failure_reason=$3,updated_at=now() WHERE org_id=$1 AND import_id=$2 AND status NOT IN ('completed','completed_with_errors')",
      [context.orgId, importId, reason],
    );
  });
}

async function processRows(
  workerEnv: Env,
  message: OrderImportMessage,
): Promise<void> {
  const authority = await loadCurrentAuthority(workerEnv, message.tenant);
  if (!authority.authorized) {
    await markImportRefused(
      authority.context,
      message.importId,
      "Import refused because its starter is no longer an owner or admin of this company.",
    );
    return;
  }

  await assertCompanyPlanAllowsWork(authority.context);
  await withTenantDatabase(authority.context, async (client) => {
    const found = await client.query(
      "SELECT status FROM public.order_imports WHERE org_id=$1 AND import_id=$2",
      [message.tenant.orgId, message.importId],
    );
    if (!found.rowCount) throw new Error("Import record is missing for this company.");
    const importStatus = String(found.rows[0].status);
    if (
      importStatus === "refused" ||
      importStatus === "queue_failed" ||
      importStatus === "completed" ||
      importStatus === "completed_with_errors"
    ) {
      return;
    }

    for (const row of message.rows) {
      // Check D1 again before each row so removal or demotion stops later batches.
      const currentAuthority = await loadCurrentAuthority(workerEnv, message.tenant);
      if (!currentAuthority.authorized) {
        await client.query(
          "UPDATE public.order_imports SET status='refused',processed_rows=total_rows,failed_rows=GREATEST(total_rows-imported_rows,0),failure_reason=$3,updated_at=now() WHERE org_id=$1 AND import_id=$2",
          [
            message.tenant.orgId,
            message.importId,
            "Import stopped because its starter was removed or demoted during processing.",
          ],
        );
        return;
      }

      await assertCompanyPlanAllowsWork(currentAuthority.context);
      const claim = await client.query(
        "INSERT INTO public.order_import_rows (org_id,import_id,row_number,order_id,status) VALUES ($1,$2,$3,$4,'processing') ON CONFLICT (org_id,import_id,row_number) DO NOTHING RETURNING row_number",
        [
          message.tenant.orgId,
          message.importId,
          row.rowNumber,
          row.values[0]?.trim() ?? null,
        ],
      );
      if (!claim.rowCount) continue;

      const validation = validateOrderImportRow(row);
      if (!validation.ok) {
        await client.query(
          "UPDATE public.order_import_rows SET status='failed',error_reason=$4,updated_at=now() WHERE org_id=$1 AND import_id=$2 AND row_number=$3",
          [message.tenant.orgId, message.importId, row.rowNumber, validation.reason],
        );
        continue;
      }

      const order = validation.value;
      const customer = await client.query(
        "SELECT 1 FROM public.customers WHERE org_id=$1 AND customer_id=$2",
        [message.tenant.orgId, order.customerId],
      );
      const product = await client.query(
        "SELECT 1 FROM public.products WHERE org_id=$1 AND product_id=$2",
        [message.tenant.orgId, order.productId],
      );
      if (!customer.rowCount || !product.rowCount) {
        await client.query(
          "UPDATE public.order_import_rows SET status='failed',error_reason=$4,updated_at=now() WHERE org_id=$1 AND import_id=$2 AND row_number=$3",
          [
            message.tenant.orgId,
            message.importId,
            row.rowNumber,
            !customer.rowCount
              ? "customer_id was not found in this company's catalogue."
              : "product_id was not found in this company's catalogue.",
          ],
        );
        continue;
      }

      const insertedOrder = await client.query(
        "INSERT INTO public.orders (org_id,order_id,customer_id,order_date,status) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (org_id,order_id) DO NOTHING RETURNING order_id",
        [
          message.tenant.orgId,
          order.orderId,
          order.customerId,
          order.orderDate,
          order.status,
        ],
      );
      if (!insertedOrder.rowCount) {
        await client.query(
          "UPDATE public.order_import_rows SET status='failed',error_reason=$4,updated_at=now() WHERE org_id=$1 AND import_id=$2 AND row_number=$3",
          [
            message.tenant.orgId,
            message.importId,
            row.rowNumber,
            "order_id already exists in this company's sales history.",
          ],
        );
        continue;
      }

      await client.query(
        "INSERT INTO public.order_items (org_id,order_id,line_no,product_id,quantity,unit_price) VALUES ($1,$2,1,$3,$4,$5)",
        [
          message.tenant.orgId,
          order.orderId,
          order.productId,
          order.quantity,
          order.unitPrice,
        ],
      );
      await client.query(
        "UPDATE public.order_import_rows SET status='imported',updated_at=now() WHERE org_id=$1 AND import_id=$2 AND row_number=$3",
        [message.tenant.orgId, message.importId, row.rowNumber],
      );
    }

    await updateImportCounters(client, message.tenant.orgId, message.importId);
  });
}

async function markDeadLetterRows(
  context: TenantContext,
  message: OrderImportMessage,
): Promise<void> {
  await withTenantDatabase(context, async (client) => {
    const found = await client.query(
      "SELECT status FROM public.order_imports WHERE org_id=$1 AND import_id=$2",
      [context.orgId, message.importId],
    );
    if (!found.rowCount) return;
    for (const row of message.rows) {
      await client.query(
        "INSERT INTO public.order_import_rows (org_id,import_id,row_number,order_id,status,error_reason) VALUES ($1,$2,$3,$4,'failed','Queue delivery exhausted retries.') ON CONFLICT (org_id,import_id,row_number) DO UPDATE SET status=CASE WHEN public.order_import_rows.status='imported' THEN 'imported' ELSE 'failed' END,error_reason=CASE WHEN public.order_import_rows.status='imported' THEN public.order_import_rows.error_reason ELSE 'Queue delivery exhausted retries.' END,updated_at=now()",
        [
          context.orgId,
          message.importId,
          row.rowNumber,
          row.values[0]?.trim() ?? null,
        ],
      );
    }
    await updateImportCounters(client, context.orgId, message.importId);
  });
}

async function handleMessages(
  batch: MessageBatch<OrderImportMessage>,
  workerEnv: Env,
  deadLetter: boolean,
): Promise<void> {
  // Imports share a single summary row. Sequential message handling prevents
  // concurrent batches from overwriting each other's progress counters.
  for (const message of batch.messages) {
    if (!validMessage(message.body)) {
      console.error("Invalid order import queue message; acknowledging poison message.");
      message.ack();
      continue;
    }
    try {
      const authority = await loadCurrentAuthority(workerEnv, message.body.tenant);
      if (deadLetter) {
        await markDeadLetterRows(authority.context, message.body);
        message.ack();
        continue;
      }
      await processRows(workerEnv, message.body);
      message.ack();
    } catch (error) {
      console.error("Order import batch will be retried", {
        importId: message.body.importId,
        rowCount: message.body.rows.length,
        errorType: error instanceof Error ? error.name : "unknown",
      });
      message.retry({ delaySeconds: 30 });
    }
  }
}

export function consumeOrderImportBatch(
  batch: MessageBatch<OrderImportMessage>,
  workerEnv: Env,
): Promise<void> {
  return handleMessages(batch, workerEnv, false);
}

export function consumeOrderImportDeadLetterBatch(
  batch: MessageBatch<OrderImportMessage>,
  workerEnv: Env,
): Promise<void> {
  return handleMessages(batch, workerEnv, true);
}
