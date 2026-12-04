import { env } from "cloudflare:workers";
import { McpServer } from "@modelcontextprotocol/server";
import { registerAppResource, registerAppTool, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import { TASK_STATUS_WIDGET_HTML } from "./generated/widgets";
import { cancelOwnedReportRun, confirmOwnedReportPeriod, getOwnedReportRun } from "./report-task-store";
import { createTaskHandle, supportsTasksCapability } from "./tasks-extension";
import type { ServerContext } from "@modelcontextprotocol/server";
import { getMcpAuthContext } from "agents/mcp/server";
import { z } from "zod";
import { withTenantDatabase } from "./db";
import { validateSalesReportPeriod, requiresLongReportConfirmation } from "./sales-report-aggregate";
import { tenantEnvelope } from "./tenant";
import type { TenantContext } from "./types";

const APPROVAL_EVENT = "report-approval";
const TASK_STATUS_URI = "ui://gearstock/task-status.html";

function identity(): TenantContext {
  const value = getMcpAuthContext()?.props as TenantContext | undefined;
  if (!value?.userId || !value.orgId) {
    throw new Error("Missing verified GearStock identity.");
  }
  return value;
}

function failure(message: string, data: Record<string, unknown>) {
  return {
    isError: true,
    content: [{ type: "text" as const, text: message }],
    structuredContent: data,
  };
}

export function canApproveSalesReport(role: string | null | undefined): boolean {
  return role === "owner" || role === "admin";
}

export function registerSalesReportTools(server: McpServer): void {
  registerAppResource(server, "GearStock report task status", TASK_STATUS_URI, { mimeType: RESOURCE_MIME_TYPE }, async () => ({
    contents: [{ uri: TASK_STATUS_URI, mimeType: RESOURCE_MIME_TYPE, text: TASK_STATUS_WIDGET_HTML }],
  }));

  registerAppTool(
    server,
    "start_sales_report",
    {
      title: "Generate a sales report",
      description:
        "Start a durable sales report for a period of at most five years. Periods longer than one year require confirmation from the same user before the Workflow reads company data. The report reads order lines in pages, summarizes revenue by month, product and customer, and waits for a company administrator to approve publication. Returns a run ID immediately; use get_report_status to monitor it.",
      inputSchema: z.object({
        periodStart: z.string().date(),
        periodEnd: z.string().date(),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
      _meta: { ui: { resourceUri: TASK_STATUS_URI } },
    },
    async ({ periodStart, periodEnd }, context: ServerContext) => {
      const user = identity();
      const validation = validateSalesReportPeriod(periodStart, periodEnd);
      if (!validation.ok) {
        return failure(validation.reason, { runId: "", status: "rejected" });
      }

      const runId = crypto.randomUUID();
      try {
        await withTenantDatabase(user, async (client) => {
          await client.query(
            "INSERT INTO public.report_runs (org_id,run_id,started_by,period_start,period_end,status,stage) " +
              "VALUES ($1,$2,$3,$4,$5,'queued','queued')",
            [user.orgId, runId, user.userId, periodStart, periodEnd],
          );
        });

        try {
          await env.SALES_REPORT.create({
            id: runId,
            params: {
              tenant: tenantEnvelope(user),
              runId,
              periodStart,
              periodEnd,
              requiresConfirmation: requiresLongReportConfirmation(periodStart, periodEnd),
            },
            retention: {
              successRetention: "7 days",
              errorRetention: "14 days",
            },
          });
        } catch (error) {
          await withTenantDatabase(user, async (client) => {
            await client.query(
              "UPDATE public.report_runs SET status='failed',stage='failed',error_message='The Workflow instance could not be started.',updated_at=now() WHERE org_id=$1 AND run_id=$2",
              [user.orgId, runId],
            );
          });
          console.error("Sales report Workflow start failed", {
            runId,
            errorType: error instanceof Error ? error.name : "unknown",
          });
          return failure("The sales report could not be started.", {
            runId,
            status: "failed",
          });
        }

        if (supportsTasksCapability(context)) {
          const record = await getOwnedReportRun(user, runId);
          const now = new Date();
          return createTaskHandle(
            runId,
            record?.created_at ?? now,
            record?.updated_at ?? now,
          );
        }

        return {
          content: [
            {
              type: "text",
              text:
                "Started sales report " +
                runId +
                " for " +
                periodStart +
                " through " +
                periodEnd +
                " (end date exclusive)." +
                (requiresLongReportConfirmation(periodStart, periodEnd)
                  ? " This period exceeds one year and requires confirmation before report generation."
                  : "") +
                " Check progress with get_report_status.",
            },
          ],
          structuredContent: { runId, status: "queued" as const },
        };
      } catch (error) {
        console.error("Sales report record creation failed", {
          runId,
          errorType: error instanceof Error ? error.name : "unknown",
        });
        return failure("The sales report could not be initialized.", {
          runId: "",
          status: "failed",
        });
      }
    },
  );

  registerAppTool(
    server,
    "get_report_status",
    {
      title: "Check sales report status",
      description:
        "Check a report you started in your selected company. Returns the Workflow status, current stage, any safe error reason and the summary after an administrator has approved publication.",
      inputSchema: z.object({ runId: z.string().uuid() }),
      outputSchema: z.object({
        runId: z.string().uuid(),
        status: z.string(),
        stage: z.string(),
        workflowStatus: z.string().nullable(),
        error: z.string().nullable(),
        reportId: z.string().nullable(),
        report: z.record(z.string(), z.unknown()).nullable(),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      _meta: { ui: { resourceUri: TASK_STATUS_URI } },
    },
    async ({ runId }) => {
      const user = identity();
      try {
        const record = await withTenantDatabase(user, async (client) => {
          const result = await client.query(
            "SELECT run_id,status,stage,error_message,report_id,report_data " +
              "FROM public.report_runs WHERE org_id=$1 AND run_id=$2 AND started_by=$3",
            [user.orgId, runId, user.userId],
          );
          return result.rows[0] as
            | {
                run_id: string;
                status: string;
                stage: string;
                error_message: string | null;
                report_id: string | null;
                report_data: Record<string, unknown> | null;
              }
            | undefined;
        });
        if (!record) {
          return failure("That report run was not found among reports you started in this company.", {
            runId,
            status: "not_found",
            stage: "not_found",
            workflowStatus: null,
            error: null,
            reportId: null,
            report: null,
          });
        }

        let workflowStatus: string | null = null;
        try {
          const instance = await env.SALES_REPORT.get(runId);
          const status = await instance.status();
          workflowStatus = status.status;
        } catch {
          // Workflow state can expire before the durable report record.
        }

        const report =
          record.status === "published" && record.report_data
            ? record.report_data
            : null;
        const data = {
          runId,
          status: record.status,
          stage: record.stage,
          workflowStatus,
          error: record.error_message,
          reportId: record.report_id,
          report,
        };
        return {
          content: [
            {
              type: "text",
              text:
                "Report " +
                data.status +
                " at stage " +
                data.stage +
                (workflowStatus ? " (Workflow " + workflowStatus + ")" : "") +
                (data.error ? ". " + data.error : "") +
                (report ? ". The published report is ready." : ""),
            },
          ],
          structuredContent: data,
        };
      } catch (error) {
        return failure(
          "Could not read sales report status: " +
            (error instanceof Error ? error.message : "database error"),
          {
            runId,
            status: "error",
            stage: "error",
            workflowStatus: null,
            error: null,
            reportId: null,
            report: null,
          },
        );
      }
    },
  );


  server.registerTool(
    "confirm_report_period",
    {
      title: "Confirm a long-period sales report",
      description:
        "Fallback for clients without MCP Tasks support. Only the same user who started the report can confirm or decline a period longer than one year.",
      inputSchema: z.object({ runId: z.string().uuid(), confirmed: z.boolean() }),
      outputSchema: z.object({ accepted: z.boolean(), runId: z.string(), status: z.string() }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ runId, confirmed }) => {
      const outcome = await confirmOwnedReportPeriod(identity(), runId, confirmed);
      if (outcome === "not_found") {
        return failure("That report was not found among reports you started in this company.", {
          accepted: false, runId, status: "not_found",
        });
      }
      if (outcome === "not_waiting") {
        return failure("That report is not waiting for long-period confirmation.", {
          accepted: false, runId, status: "not_waiting",
        });
      }
      return {
        content: [{
          type: "text",
          text: outcome === "confirmed"
            ? "Long-period confirmation accepted. The Workflow will re-check membership and continue."
            : "The report was cancelled because confirmation was declined or the starter was removed.",
        }],
        structuredContent: { accepted: outcome === "confirmed", runId, status: outcome },
      };
    },
  );

  server.registerTool(
    "approve_report",
    {
      title: "Approve and publish a sales report",
      description:
        "Approve a report started by a company member. Only a current company owner or admin may approve. The Workflow re-checks the starter's membership and the approver's current admin role immediately before publishing.",
      inputSchema: z.object({ runId: z.string().uuid() }),
      outputSchema: z.object({
        accepted: z.boolean(),
        runId: z.string().uuid(),
        status: z.string(),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ runId }) => {
      const user = identity();
      if (!canApproveSalesReport(user.role)) {
        return failure("FORBIDDEN: only current company owners and admins may approve reports.", {
          accepted: false,
          runId,
          status: "forbidden",
        });
      }

      try {
        const record = await withTenantDatabase(user, async (client) => {
          const result = await client.query(
            "SELECT status,started_by FROM public.report_runs WHERE org_id=$1 AND run_id=$2",
            [user.orgId, runId],
          );
          return result.rows[0] as { status: string; started_by: string } | undefined;
        });
        if (!record || record.status !== "awaiting_approval") {
          return failure("That report is not awaiting approval in your selected company.", {
            accepted: false,
            runId,
            status: record?.status ?? "not_found",
          });
        }

        const instance = await env.SALES_REPORT.get(runId);
        await instance.sendEvent({
          type: APPROVAL_EVENT,
          payload: {
            orgId: user.orgId,
            runId,
            approverUserId: user.userId,
            approved: true,
          },
        });

        return {
          content: [
            {
              type: "text",
              text:
                "Approval sent for report " +
                runId +
                ". The Workflow will re-check authority before publishing.",
            },
          ],
          structuredContent: { accepted: true, runId, status: "approval_sent" },
        };
      } catch (error) {
        return failure(
          "Could not send the approval event. Check that the report is still waiting for approval.",
          { accepted: false, runId, status: "approval_failed" },
        );
      }
    },
  );
  server.registerTool(
    "cancel_sales_report",
    {
      title:"Cancel my sales report",
      description:"Cancel a sales report run started by you in the selected company. This action requires a separate confirmation and cannot cancel another user report.",
      inputSchema:z.object({runId:z.string().uuid()}),
      outputSchema:z.object({cancelled:z.boolean(),runId:z.string().uuid(),status:z.enum(["cancelled","already_finished","not_found"])}),
      annotations:{readOnlyHint:false,destructiveHint:true,idempotentHint:false,openWorldHint:false}
    },
    async({runId})=>{
      const user=identity();
      try{
        const outcome=await cancelOwnedReportRun(user,runId,"The report was cancelled by its starter after explicit confirmation.");
        return {content:[{type:"text",text:outcome==="cancelled"?"Cancelled your sales report "+runId+".":outcome==="already_finished"?"That report has already finished; no cancellation was needed.":"That report was not found among reports you started in this company."}],
          structuredContent:{cancelled:outcome==="cancelled",runId,status:outcome}};
      }catch{
        return failure("Could not cancel the sales report. No additional action was taken.",{cancelled:false,runId,status:"not_found"});
      }
    }
  );

}
