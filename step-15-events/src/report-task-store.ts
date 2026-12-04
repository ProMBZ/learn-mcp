import { env } from "cloudflare:workers";
import { withTenantDatabase } from "./db";
import type { TenantContext } from "./types";

export const REPORT_PERIOD_CONFIRMATION_EVENT = "report-period-confirmation";
export const REPORT_PERIOD_CONFIRMATION_KEY = "confirm-long-report-period";

export interface ReportRunRecord {
  org_id: string;
  run_id: string;
  started_by: string;
  status: string;
  stage: string;
  error_message: string | null;
  report_id: string | null;
  report_data: Record<string, unknown> | null;
  created_at: Date | string;
  updated_at: Date | string;
}

export function canAccessReportRun(
  row: Pick<ReportRunRecord, "org_id" | "started_by"> | null | undefined,
  orgId: string,
  userId: string,
): boolean {
  return Boolean(row && row.org_id === orgId && row.started_by === userId);
}
export function isTerminalReportStatus(status: string): boolean {
  return ["published", "cancelled", "failed", "refused", "expired"].includes(status);
}
export function canCancelReportStatus(status: string): boolean {
  return !isTerminalReportStatus(status);
}
export function mapReportStatusToTaskStatus(
  status: string,
): "working" | "input_required" | "completed" | "cancelled" | "failed" {
  if (status === "awaiting_confirmation") return "input_required";
  if (status === "published") return "completed";
  if (status === "cancelled") return "cancelled";
  if (status === "failed") return "failed";
  if (["refused", "expired", "queue_failed"].includes(status)) return "completed";
  return "working";
}
export function shouldCancelForMissingStarter(memberExists: boolean): boolean {
  return !memberExists;
}

export async function getOwnedReportRun(
  context: TenantContext,
  runId: string,
): Promise<ReportRunRecord | null> {
  return withTenantDatabase(context, async (client) => {
    const result = await client.query(
      "SELECT org_id,run_id,started_by,status,stage,error_message,report_id,report_data,created_at,updated_at " +
        "FROM public.report_runs WHERE org_id=$1 AND run_id=$2 AND started_by=$3",
      [context.orgId, runId, context.userId],
    );
    return (result.rows[0] as ReportRunRecord | undefined) ?? null;
  });
}

export async function cancelOwnedReportRun(
  context: TenantContext,
  runId: string,
  reason: string,
): Promise<"not_found" | "cancelled" | "already_finished"> {
  const outcome = await withTenantDatabase(context, async (client) => {
    const changed = await client.query(
      "UPDATE public.report_runs SET status='cancelled',stage='cancelled',error_message=$4,updated_at=now() " +
        "WHERE org_id=$1 AND run_id=$2 AND started_by=$3 " +
        "AND status NOT IN ('published','cancelled','failed','refused','expired') RETURNING run_id",
      [context.orgId, runId, context.userId, reason],
    );
    if (changed.rowCount === 1) return "cancelled" as const;
    const existing = await client.query(
      "SELECT run_id FROM public.report_runs WHERE org_id=$1 AND run_id=$2 AND started_by=$3",
      [context.orgId, runId, context.userId],
    );
    return existing.rowCount ? "already_finished" as const : "not_found" as const;
  });
  if (outcome === "cancelled") {
    try {
      await (await env.SALES_REPORT.get(runId)).terminate();
    } catch (error) {
      console.warn("Workflow termination did not complete", {
        runId,
        errorType: error instanceof Error ? error.name : "unknown",
      });
    }
  }
  return outcome;
}

export async function confirmOwnedReportPeriod(
  context: TenantContext,
  runId: string,
  confirmed: boolean,
): Promise<"not_found" | "not_waiting" | "confirmed" | "cancelled" | "member_removed"> {
  const record = await getOwnedReportRun(context, runId);
  if (!record) return "not_found";
  if (record.status !== "awaiting_confirmation") return "not_waiting";
  if (!confirmed) {
    const outcome = await cancelOwnedReportRun(context, runId, "The report starter declined the long-period confirmation.");
    return outcome === "not_found" ? "not_found" : "cancelled";
  }
  const member = await env.AUTH_DB.prepare(
    'SELECT 1 AS member FROM member WHERE "organizationId"=?1 AND "userId"=?2 LIMIT 1',
  ).bind(context.orgId, context.userId).first<{ member: number }>();
  if (!member) {
    const outcome = await cancelOwnedReportRun(
      context,
      runId,
      "The report was cancelled because its starter is no longer a member of this company.",
    );
    return outcome === "not_found" ? "not_found" : "member_removed";
  }
  await (await env.SALES_REPORT.get(runId)).sendEvent({
    type: REPORT_PERIOD_CONFIRMATION_EVENT,
    payload: { orgId: context.orgId, userId: context.userId, runId, confirmed: true },
  });
  return "confirmed";
}
