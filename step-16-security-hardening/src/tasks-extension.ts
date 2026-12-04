import { env } from "cloudflare:workers";
import { markUntrustedBusinessFields } from "./security-utils";
import {
  CLIENT_CAPABILITIES_META_KEY,
  MissingRequiredClientCapabilityError,
  ProtocolError,
  type CallToolResult,
  type ServerContext,
  type ServerCapabilities,
} from "@modelcontextprotocol/server";
import type { McpServer } from "@modelcontextprotocol/server";
import { getMcpAuthContext } from "agents/mcp/server";
import { z } from "zod";
import {
  getOwnedReportRun,
  confirmOwnedReportPeriod,
  cancelOwnedReportRun,
  mapReportStatusToTaskStatus,
  REPORT_PERIOD_CONFIRMATION_KEY,
} from "./report-task-store";
import type { ReportRunRecord } from "./report-task-store";
import type { TenantContext } from "./types";

export const TASKS_EXTENSION_ID = "io.modelcontextprotocol/tasks";
const TASK_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const POLL_INTERVAL_MS = 2500;

function identity(): TenantContext {
  const user = getMcpAuthContext()?.props as TenantContext | undefined;
  if (!user?.userId || !user.orgId) {
    throw new ProtocolError(-32602, "Missing verified GearStock identity.");
  }
  return user;
}

export function supportsTasksCapability(context: ServerContext): boolean {
  const envelope = context.mcpReq.envelope as Record<string, unknown> | undefined;
  const capabilities = envelope?.[CLIENT_CAPABILITIES_META_KEY] as
    | { extensions?: Record<string, unknown> }
    | undefined;

  return Boolean(
    capabilities?.extensions &&
      Object.prototype.hasOwnProperty.call(
        capabilities.extensions,
        TASKS_EXTENSION_ID,
      ),
  );
}

function requireTasksCapability(context: ServerContext): void {
  if (!supportsTasksCapability(context)) {
    throw new MissingRequiredClientCapabilityError({
      requiredCapabilities: {
        extensions: { [TASKS_EXTENSION_ID]: {} },
      },
    });
  }
}

function iso(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime())
    ? date.toISOString()
    : new Date().toISOString();
}

function taskResult(row: ReportRunRecord): Record<string, unknown> {
  const base = {
    resultType: "complete",
    taskId: row.run_id,
    createdAt: iso(row.created_at),
    lastUpdatedAt: iso(row.updated_at),
    ttlMs: TASK_TTL_MS,
    pollIntervalMs: POLL_INTERVAL_MS,
    statusMessage: row.error_message || row.stage,
  };
  const status = mapReportStatusToTaskStatus(row.status);

  if (status === "input_required") {
    return {
      ...base,
      status,
      statusMessage:
        "Waiting for the report starter to confirm a period longer than one year.",
      inputRequests: {
        [REPORT_PERIOD_CONFIRMATION_KEY]: {
          method: "elicitation/create",
          params: {
            mode: "form",
            message:
              "This sales report covers more than one year. Confirm that GearStock should read and summarize this period for your company.",
            requestedSchema: {
              type: "object",
              properties: {
                confirmed: {
                  type: "boolean",
                  title: "I confirm this long-period report",
                },
              },
              required: ["confirmed"],
            },
          },
        },
      },
    };
  }

  if (status === "completed") {
    const businessError = row.status !== "published";
    const message =
      row.status === "published"
        ? "The GearStock sales report was approved and published."
        : row.error_message ||
          (row.status === "expired"
            ? "The sales report expired before confirmation or approval."
            : "The sales report was not published.");
    return {
      ...base,
      status,
      statusMessage: message,
      result: {
        content: [{ type: "text", text: message }],
        structuredContent: {
          runId: row.run_id,
          reportId: row.report_id,
          status: row.status,
          report: row.status === "published" ? row.report_data : null,
        },
        isError: businessError,
      },
    };
  }

  if (status === "failed") {
    return {
      ...base,
      status,
      error: {
        code: -32603,
        message: row.error_message || "The sales report Workflow failed.",
      },
    };
  }

  return {
    ...base,
    status,
    statusMessage:
      status === "cancelled"
        ? row.error_message || "The report was cancelled."
        : row.stage,
  };
}

function notFound(): never {
  // Use the same response for unknown, other-user and other-company IDs.
  throw new ProtocolError(-32602, "Task not found for this user and company.");
}

function installTaskHandlers(server: McpServer): void {
  server.server.registerCapabilities({
    extensions: {
      [TASKS_EXTENSION_ID]: {},
    },
  } as ServerCapabilities);

  server.server.setRequestHandler(
    "tasks/get",
    { params: z.object({ taskId: z.string().uuid() }) },
    async ({ taskId }, context) => {
      requireTasksCapability(context);
      const user = identity();
      const currentMember = await env.AUTH_DB.prepare(
        'SELECT 1 AS member FROM member WHERE "organizationId"=?1 AND "userId"=?2 LIMIT 1',
      ).bind(user.orgId,user.userId).first<{member:number}>();
      if (!currentMember) return notFound();
      const record = await getOwnedReportRun(user, taskId);
      if (!record) return notFound();
      return markUntrustedBusinessFields(taskResult(record)) as ReturnType<typeof taskResult>;
    },
  );

  server.server.setRequestHandler(
    "tasks/update",
    {
      params: z.object({
        taskId: z.string().uuid(),
        inputResponses: z.record(z.string(), z.unknown()).optional(),
      }),
    },
    async ({ taskId, inputResponses }, context) => {
      requireTasksCapability(context);
      const scopes = context.http?.authInfo?.scopes ?? [];
      if (!scopes.includes("mcp:write")) {
        throw new ProtocolError(-32602, "The mcp:write scope is required to update a Task.");
      }
      const user = identity();
      const currentMember = await env.AUTH_DB.prepare(
        'SELECT 1 AS member FROM member WHERE "organizationId"=?1 AND "userId"=?2 LIMIT 1',
      ).bind(user.orgId,user.userId).first<{member:number}>();
      if (!currentMember) return notFound();
      const record = await getOwnedReportRun(user, taskId);
      if (!record) return notFound();

      const response = inputResponses?.[REPORT_PERIOD_CONFIRMATION_KEY] as
        | { action?: unknown; content?: Record<string, unknown> }
        | undefined;

      if (!response || record.status !== "awaiting_confirmation") {
        return { resultType: "complete" };
      }

      if (response.action === "accept" && response.content?.confirmed === true) {
        const outcome = await confirmOwnedReportPeriod(user, taskId, true);
        if (outcome === "not_found") return notFound();
      } else if (
        response.action === "decline" ||
        response.action === "cancel" ||
        response.action === "accept"
      ) {
        await cancelOwnedReportRun(
          user,
          taskId,
          "The long-period confirmation was declined by the report starter.",
        );
      }

      return { resultType: "complete" };
    },
  );

  server.server.setRequestHandler(
    "tasks/cancel",
    { params: z.object({ taskId: z.string().uuid() }) },
    async ({ taskId }, context) => {
      requireTasksCapability(context);
      throw new ProtocolError(-32602, "Task " + taskId + " cannot be cancelled directly. Use the cancel_sales_report tool so the action is confirmed and consumed once.");
    },
  );
}

export { installTaskHandlers };

export function createTaskHandle(
  runId: string,
  createdAt: Date | string,
  lastUpdatedAt: Date | string,
): CallToolResult {
  return {
    resultType: "task",
    taskId: runId,
    status: "working",
    statusMessage: "The sales report Workflow has started.",
    createdAt: iso(createdAt),
    lastUpdatedAt: iso(lastUpdatedAt),
    ttlMs: TASK_TTL_MS,
    pollIntervalMs: POLL_INTERVAL_MS,
    content: [],
  };
}
