import {
  CLIENT_CAPABILITIES_META_KEY,
  MissingRequiredClientCapabilityError,
  ProtocolError,
  type ServerContext,
  type ServerExtension,
} from "@modelcontextprotocol/server";
import { getMcpAuthContext } from "agents/mcp/server";
import { z } from "zod";
import { getOwnedReportRun, confirmOwnedReportPeriod, cancelOwnedReportRun, mapReportStatusToTaskStatus, REPORT_PERIOD_CONFIRMATION_KEY, } from "./report-task-store";
import type { ReportRunRecord } from "./report-task-store";
import type { TenantContext } from "./types";

export const TASKS_EXTENSION_ID = "io.modelcontextprotocol/tasks";
const TASK_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const POLL_INTERVAL_MS = 2500;

function identity(): TenantContext {
  const user = getMcpAuthContext()?.props as TenantContext | undefined;
  if (!user?.userId || !user.orgId) throw new ProtocolError(-32602, "Missing verified GearStock identity.");
  return user;
}

export function supportsTasksCapability(context: ServerContext): boolean {
  const envelope = context.mcpReq.envelope as Record<string, unknown> | undefined;
  const caps = envelope?.[CLIENT_CAPABILITIES_META_KEY] as
    | { extensions?: Record<string, unknown> }
    | undefined;
  return Boolean(caps?.extensions && Object.prototype.hasOwnProperty.call(caps.extensions, TASKS_EXTENSION_ID));
}

function requireTasksCapability(context: ServerContext): void {
  if (!supportsTasksCapability(context)) {
    throw new MissingRequiredClientCapabilityError({
      requiredCapabilities: { extensions: { [TASKS_EXTENSION_ID]: {} } },
    });
  }
}

function iso(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : new Date().toISOString();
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
      statusMessage: "Waiting for the report starter to confirm a period longer than one year.",
      inputRequests: {
        [REPORT_PERIOD_CONFIRMATION_KEY]: {
          method: "elicitation/create",
          params: {
            mode: "form",
            message: "This report covers more than one year. Confirm that GearStock should read and summarize this company sales period.",
            requestedSchema: {
              type: "object",
              properties: {
                confirmed: { type: "boolean", title: "I confirm this long-period report" },
              },
              required: ["confirmed"],
            },
          },
        },
      },
    };
  }

  if (status === "completed") {
    return {
      ...base,
      status,
      statusMessage: "The report was approved and published.",
      result: {
        content: [{ type: "text", text: "The GearStock sales report was approved and published." }],
        structuredContent: {
          runId: row.run_id,
          reportId: row.report_id,
          status: "published",
          report: row.report_data,
        },
        isError: false,
      },
    };
  }

  if (status === "failed") {
    return {
      ...base,
      status,
      error: {
        code: -32603,
        message: row.error_message || "The sales report could not be completed.",
      },
    };
  }

  return {
    ...base,
    status,
    statusMessage: status === "cancelled"
      ? row.error_message || "The report was cancelled."
      : row.stage,
  };
}

function notFound(): never {
  throw new ProtocolError(-32602, "Task not found for this user and company.");
}

export function createTasksExtension(): ServerExtension {
  return {
    id: TASKS_EXTENSION_ID,
    setup(ctx) {
      ctx.capability({});
      ctx.mcp.server.acceptResultType("tools/call", "task");

      ctx.use("tools/call", async (request, context, next) => {
        const result = await next(request, context);
        const params = request.params as Record<string, unknown> | undefined;
        if (params?.name !== "start_sales_report" || !supportsTasksCapability(context)) return result;

        const structured = (result as Record<string, unknown>).structuredContent as
          | Record<string, unknown>
          | undefined;
        const runId = typeof structured?.runId === "string" ? structured.runId : "";
        if (!runId || (result as Record<string, unknown>).isError === true) return result;

        const record = await getOwnedReportRun(identity(), runId);
        if (!record) return result;

        const meta = (result as Record<string, unknown>)._meta;
        return {
          resultType: "task",
          taskId: runId,
          status: "working",
          statusMessage: "The sales report Workflow has started.",
          createdAt: iso(record.created_at),
          lastUpdatedAt: iso(record.updated_at),
          ttlMs: TASK_TTL_MS,
          pollIntervalMs: POLL_INTERVAL_MS,
          ...(meta ? { _meta: meta } : {}),
        };
      });

      ctx.setRequestHandler(
        "tasks/get",
        { params: z.object({ taskId: z.string().uuid() }) },
        async ({ taskId }, context) => {
          requireTasksCapability(context);
          const record = await getOwnedReportRun(identity(), taskId);
          if (!record) return notFound();
          return taskResult(record);
        },
      );

      ctx.setRequestHandler(
        "tasks/update",
        { params: z.object({ taskId: z.string().uuid() }) },
        async ({ taskId }, context) => {
          requireTasksCapability(context);
          const user = identity();
          const record = await getOwnedReportRun(user, taskId);
          if (!record) return notFound();

          const response = context.mcpReq.inputResponses?.[REPORT_PERIOD_CONFIRMATION_KEY] as
            | { action?: unknown; content?: Record<string, unknown> }
            | undefined;
          if (!response || record.status !== "awaiting_confirmation") return { resultType: "complete" };

          if (response.action === "accept" && response.content?.confirmed === true) {
            const outcome = await confirmOwnedReportPeriod(user, taskId, true);
            if (outcome === "not_found") return notFound();
          } else if (
            response.action === "decline" ||
            response.action === "cancel" ||
            response.action === "accept"
          ) {
            await cancelOwnedReportRun(user, taskId, "The long-period confirmation was declined by the report starter.");
          }
          return { resultType: "complete" };
        },
      );

      ctx.setRequestHandler(
        "tasks/cancel",
        { params: z.object({ taskId: z.string().uuid() }) },
        async ({ taskId }, context) => {
          requireTasksCapability(context);
          const user = identity();
          const record = await getOwnedReportRun(user, taskId);
          if (!record) return notFound();
          await cancelOwnedReportRun(user, taskId, "The task was cancelled by its starter.");
          return { resultType: "complete" };
        },
      );
    },
  };
}
