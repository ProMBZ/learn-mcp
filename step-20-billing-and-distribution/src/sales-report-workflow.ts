import { withSpan } from "./observability";
import {
  WorkflowEntrypoint,
  type WorkflowEvent,
  type WorkflowStep,
} from "cloudflare:workers";
import { withTenantDatabase } from "./db";
import { assertCompanyPlanAllowsWork } from "./billing";
import {
  addSalesReportRow,
  createSalesReportAccumulator,
  finalizeSalesReport,
  type SalesReportRow,
} from "./sales-report-aggregate";
import type {
  Env,
  SalesReportSummary,
  SalesReportWorkflowParams,
  SalesReportWorkflowResult,
  TenantContext,
  TenantEnvelope,
} from "./types";

const PAGE_SIZE = 500;
const APPROVAL_EVENT = "report-approval";
const PERIOD_CONFIRMATION_EVENT = "report-period-confirmation";
const PERIOD_CONFIRMATION_ATTEMPTS = 288;

interface ReportPeriodConfirmationPayload {
  orgId: string;
  userId: string;
  runId: string;
  confirmed: true;
}

interface ReportApprovalPayload {
  orgId: string;
  runId: string;
  approverUserId: string;
  approved: true;
}

interface MembershipSnapshot {
  member: boolean;
  role: "owner" | "admin" | "member";
  tier: "shared" | "enterprise";
}

async function membershipSnapshot(
  env: Env,
  tenant: TenantEnvelope,
): Promise<MembershipSnapshot> {
  const member = await env.AUTH_DB.prepare(
    'SELECT role FROM member WHERE "organizationId"=?1 AND "userId"=?2 LIMIT 1',
  )
    .bind(tenant.orgId, tenant.userId)
    .first<{ role: string }>();
  const tier = await env.AUTH_DB.prepare(
    "SELECT tier FROM gearstock_tenant_tiers WHERE org_id=?1",
  )
    .bind(tenant.orgId)
    .first<{ tier: string }>();

  const role =
    member?.role === "owner" || member?.role === "admin"
      ? member.role
      : "member";
  return {
    member: Boolean(member),
    role,
    tier: tier?.tier === "enterprise" ? "enterprise" : "shared",
  };
}

function contextFrom(
  tenant: TenantEnvelope,
  snapshot: MembershipSnapshot,
): TenantContext {
  return {
    userId: tenant.userId,
    orgId: tenant.orgId,
    role: snapshot.role,
    tier: snapshot.tier,
    requestId: tenant.requestId,
  };
}

async function setRunState(
  context: TenantContext,
  runId: string,
  status: string,
  stage: string,
  errorMessage: string | null = null,
): Promise<void> {
  await withTenantDatabase(context, async (client) => {
    await client.query(
      "UPDATE public.report_runs SET status=$3,stage=$4,error_message=$5,updated_at=now() WHERE org_id=$1 AND run_id=$2 AND status NOT IN ('published','cancelled')",
      [context.orgId, runId, status, stage, errorMessage],
    );
  });
}

async function readReportSummary(
  context: TenantContext,
  params: SalesReportWorkflowParams,
): Promise<SalesReportSummary> {
  const currencyRows = await withTenantDatabase(context, async (client) => {
    const result = await client.query(
      "SELECT currency FROM public.tenant_settings WHERE org_id=$1",
      [context.orgId],
    );
    return result.rows as Array<{ currency: string }>;
  });
  const currency = currencyRows[0]?.currency ?? "USD";
  const accumulator = createSalesReportAccumulator(
    params.periodStart,
    params.periodEnd,
    currency,
  );

  let cursor: { orderDate: string; orderId: string; lineNo: number } | null = null;
  for (;;) {
    const rows = await withTenantDatabase(context, async (client) => {
      const result = await client.query(
        "SELECT o.order_id,o.order_date,o.status,c.customer_id,c.customer_name," +
          "p.product_id,p.product_name,oi.quantity,oi.unit_price,oi.line_no " +
          "FROM public.orders o " +
          "JOIN public.customers c USING(org_id,customer_id) " +
          "JOIN public.order_items oi USING(org_id,order_id) " +
          "JOIN public.products p USING(org_id,product_id) " +
          "WHERE o.org_id=$1 AND o.order_date >= $2::date AND o.order_date < $3::date " +
          "AND ($4::date IS NULL OR (o.order_date,o.order_id,oi.line_no) > ($4::date,$5::text,$6::int)) " +
          "ORDER BY o.order_date,o.order_id,oi.line_no LIMIT $7",
        [
          context.orgId,
          params.periodStart,
          params.periodEnd,
          cursor?.orderDate ?? null,
          cursor?.orderId ?? null,
          cursor?.lineNo ?? null,
          PAGE_SIZE,
        ],
      );
      return result.rows as Array<{
        order_id: string;
        order_date: string;
        status: string;
        customer_id: string;
        customer_name: string;
        product_id: string;
        product_name: string;
        quantity: number | string;
        unit_price: number | string;
        line_no: number;
      }>;
    });

    if (rows.length === 0) break;
    for (const row of rows) {
      const source: SalesReportRow = {
        orderId: String(row.order_id),
        orderDate: String(row.order_date).slice(0, 10),
        status: String(row.status),
        customerId: String(row.customer_id),
        customerName: String(row.customer_name),
        productId: String(row.product_id),
        productName: String(row.product_name),
        quantity: Number(row.quantity),
        unitPrice: Number(row.unit_price),
      };
      addSalesReportRow(accumulator, source);
    }

    const last = rows[rows.length - 1];
    cursor = {
      orderDate: String(last.order_date).slice(0, 10),
      orderId: String(last.order_id),
      lineNo: Number(last.line_no),
    };
    if (rows.length < PAGE_SIZE) break;
  }

  return finalizeSalesReport(accumulator);
}

async function markRefused(
  context: TenantContext,
  runId: string,
  reason: string,
): Promise<SalesReportWorkflowResult> {
  await setRunState(context, runId, "refused", "refused", reason);
  return { status: "refused", runId, reason };
}
async function markCancelled(
  context: TenantContext,
  runId: string,
  reason: string,
): Promise<SalesReportWorkflowResult> {
  await setRunState(context, runId, "cancelled", "cancelled", reason);
  return { status: "cancelled", runId, reason };
}

export class SalesReportWorkflow extends WorkflowEntrypoint<
  Env,
  SalesReportWorkflowParams
> {
  async run(
    event: WorkflowEvent<SalesReportWorkflowParams>,
    step: WorkflowStep,
  ): Promise<SalesReportWorkflowResult> {
    return withSpan("workflow.sales_report.run", {
      "workflow.name": "sales_report",
      "gearstock.company_id": event.payload.tenant.orgId,
      "gearstock.run_id": event.payload.runId,
      "gearstock.request_id": event.payload.tenant.requestId,
    }, async () => {
    const params = event.payload;
    let activeContext: TenantContext | null = null;

    try {
      const initial = await step.do("verify-report-starter-membership", async () =>
        membershipSnapshot(this.env, params.tenant),
      );
      activeContext = contextFrom(params.tenant, initial);
      await step.do("verify-active-billing-plan", async () => assertCompanyPlanAllowsWork(activeContext!));

      if (!initial.member) {
        return await step.do("cancel-removed-report-starter", async () =>
          markCancelled(
            activeContext!,
            params.runId,
            "The report was cancelled because its starter is no longer a member of this company.",
          ),
        );
      }

      if (params.requiresConfirmation) {
        await step.do("mark-long-report-input-required", async () => {
          await setRunState(activeContext!, params.runId, "awaiting_confirmation", "awaiting_confirmation");
          return { status: "awaiting_confirmation" };
        });

        let confirmed = false;
        for (let attempt = 0; attempt < PERIOD_CONFIRMATION_ATTEMPTS; attempt += 1) {
          let confirmationPayload: ReportPeriodConfirmationPayload | undefined;
          try {
            const confirmation = await step.waitForEvent<ReportPeriodConfirmationPayload>(
              "wait-for-long-period-confirmation-" + attempt,
              { type: PERIOD_CONFIRMATION_EVENT, timeout: "5 minutes" },
            );
            confirmationPayload = confirmation.payload;
          } catch {
            const memberCheck = await step.do(
              "recheck-starter-during-long-period-confirmation-" + attempt,
              async () => membershipSnapshot(this.env, params.tenant),
            );
            if (!memberCheck.member) {
              return await step.do("cancel-after-starter-removal-during-confirmation", async () =>
                markCancelled(
                  activeContext!,
                  params.runId,
                  "The report was cancelled because its starter was removed while confirmation was pending.",
                ),
              );
            }
            continue;
          }

          const answer = confirmationPayload;
          if (
            !answer ||
            answer.orgId !== params.tenant.orgId ||
            answer.userId !== params.tenant.userId ||
            answer.runId !== params.runId
          ) {
            return await step.do("cancel-invalid-long-period-confirmation", async () =>
              markCancelled(
                activeContext!,
                params.runId,
                "The report was cancelled because its confirmation did not match the original user and company.",
              ),
            );
          }

          const memberCheck = await step.do(
            "recheck-starter-before-long-period-resume-" + attempt,
            async () => membershipSnapshot(this.env, params.tenant),
          );
          if (!memberCheck.member) {
            return await step.do("cancel-after-membership-loss-at-confirmation", async () =>
              markCancelled(
                activeContext!,
                params.runId,
                "The report was cancelled because its starter is no longer a member of this company.",
              ),
            );
          }

          if (answer.confirmed !== true) {
            return await step.do("cancel-declined-long-period-report", async () =>
              markCancelled(
                activeContext!,
                params.runId,
                "The report starter declined the long-period confirmation.",
              ),
            );
          }
          confirmed = true;
          break;
        }

        if (!confirmed) {
          return await step.do("expire-unconfirmed-long-period-report", async () => {
            await setRunState(
              activeContext!,
              params.runId,
              "expired",
              "expired",
              "The long-period report was not confirmed within 24 hours.",
            );
            return {
              status: "expired" as const,
              runId: params.runId,
              reason: "The long-period report was not confirmed within 24 hours.",
            };
          });
        }

        await step.do("mark-long-period-confirmed", async () => {
          await setRunState(activeContext!, params.runId, "running", "period_confirmed");
          return { status: "running" };
        });
      }

      await step.do("mark-report-reading", async () => {
        await setRunState(activeContext!, params.runId, "running", "reading_sales_data");
        return { stage: "reading_sales_data" };
      });

      await step.do("verify-plan-before-reading-report", async () => assertCompanyPlanAllowsWork(activeContext!));
      const summary = await step.do(
        "read-sales-data-in-keyset-pages",
        { retries: { limit: 3, delay: "10 seconds" }, timeout: "10 minutes" },
        async () => readReportSummary(activeContext!, params),
      );

      await step.do("verify-plan-before-saving-report", async () => assertCompanyPlanAllowsWork(activeContext!));
      await step.do("save-report-for-approval", async () => {
        await withTenantDatabase(activeContext!, async (client) => {
          const updated = await client.query(
            "UPDATE public.report_runs SET status='awaiting_approval',stage='awaiting_approval',report_data=$3::jsonb,updated_at=now() " +
              "WHERE org_id=$1 AND run_id=$2 AND started_by=$4 AND status NOT IN ('published','refused','expired','failed','cancelled')",
            [params.tenant.orgId, params.runId, JSON.stringify(summary), params.tenant.userId],
          );
          if (updated.rowCount !== 1) {
            throw new Error("The report run record could not be updated.");
          }
        });
        return { status: "awaiting_approval" };
      });

      let approvalPayload: ReportApprovalPayload | undefined;
      try {
        const approval = await step.waitForEvent<ReportApprovalPayload>(
          "wait-for-report-approval",
          { type: APPROVAL_EVENT, timeout: "24 hours" },
        );
        approvalPayload = approval.payload;
      } catch {
        return await step.do("expire-report-after-approval-timeout", async () => {
          await setRunState(
            activeContext!,
            params.runId,
            "expired",
            "expired",
            "No administrator approved this report within 24 hours.",
          );
          return {
            status: "expired" as const,
            runId: params.runId,
            reason: "No administrator approved this report within 24 hours.",
          };
        });
      }

      
      if (
        !approvalPayload?.approved ||
        approvalPayload.orgId !== params.tenant.orgId ||
        approvalPayload.runId !== params.runId ||
        !approvalPayload.approverUserId
      ) {
        return await step.do("refuse-invalid-approval-event", async () =>
          markRefused(
            activeContext!,
            params.runId,
            "The approval event did not match this report and company.",
          ),
        );
      }

      return await step.do(
        "recheck-authority-and-publish-report",
        { retries: { limit: 3, delay: "10 seconds" }, timeout: "2 minutes" },
        async () => {
          const [starter, approver, tier] = await Promise.all([
            this.env.AUTH_DB.prepare(
              'SELECT role FROM member WHERE "organizationId"=?1 AND "userId"=?2 LIMIT 1',
            )
              .bind(params.tenant.orgId, params.tenant.userId)
              .first<{ role: string }>(),
            this.env.AUTH_DB.prepare(
              'SELECT role FROM member WHERE "organizationId"=?1 AND "userId"=?2 LIMIT 1',
            )
              .bind(params.tenant.orgId, approvalPayload.approverUserId)
              .first<{ role: string }>(),
            this.env.AUTH_DB.prepare(
              "SELECT tier FROM gearstock_tenant_tiers WHERE org_id=?1",
            )
              .bind(params.tenant.orgId)
              .first<{ tier: string }>(),
          ]);

          const tierValue = tier?.tier === "enterprise" ? "enterprise" : "shared";
          const roleValue =
            starter?.role === "owner" || starter?.role === "admin"
              ? starter.role
              : "member";
          const finalContext: TenantContext = {
            userId: params.tenant.userId,
            orgId: params.tenant.orgId,
            role: roleValue,
            tier: tierValue,
            requestId: params.tenant.requestId,
          };

          await assertCompanyPlanAllowsWork(finalContext);
          if (!starter) {
            return markCancelled(
              finalContext,
              params.runId,
              "The report was cancelled because its starter was removed before publication.",
            );
          }
          if (approver?.role !== "owner" && approver?.role !== "admin") {
            return markRefused(
              finalContext,
              params.runId,
              "The approving administrator no longer has an owner or admin role.",
            );
          }

          const published = await withTenantDatabase(finalContext, async (client) => {
            const locked = await client.query(
                "SELECT status FROM public.report_runs WHERE org_id=$1 AND run_id=$2 AND started_by=$3 FOR UPDATE",
                [params.tenant.orgId, params.runId, params.tenant.userId],
              );
            if (!locked.rowCount || locked.rows[0].status !== "awaiting_approval") {
              throw new Error("Report approval is no longer active; the report was cancelled or already completed.");
            }

            const existing = await client.query(
              "SELECT report_id FROM public.sales_reports WHERE org_id=$1 AND run_id=$2",
              [params.tenant.orgId, params.runId],
            );
            if (existing.rowCount) {
              const reportId = String(existing.rows[0].report_id);
              await client.query(
                "UPDATE public.report_runs SET status='published',stage='published',report_id=$3,approved_by=$4,error_message=NULL,updated_at=now() WHERE org_id=$1 AND run_id=$2",
                [params.tenant.orgId, params.runId, reportId, approvalPayload.approverUserId],
              );
              return reportId;
            }

            const stored = await client.query(
              "SELECT report_data FROM public.report_runs WHERE org_id=$1 AND run_id=$2 AND started_by=$3 AND status='awaiting_approval'",
              [params.tenant.orgId, params.runId, params.tenant.userId],
            );
            if (!stored.rowCount || !stored.rows[0].report_data) {
              throw new Error("The report draft is unavailable for publication.");
            }
            const reportId = crypto.randomUUID();
            await client.query(
              "INSERT INTO public.sales_reports (org_id,report_id,run_id,created_by,approved_by,period_start,period_end,report_data) " +
                "VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb) ON CONFLICT (org_id,run_id) DO NOTHING",
              [
                params.tenant.orgId,
                reportId,
                params.runId,
                params.tenant.userId,
                approvalPayload.approverUserId,
                params.periodStart,
                params.periodEnd,
                JSON.stringify(stored.rows[0].report_data),
              ],
            );
            const finalReport = await client.query(
              "SELECT report_id FROM public.sales_reports WHERE org_id=$1 AND run_id=$2",
              [params.tenant.orgId, params.runId],
            );
            if (!finalReport.rowCount) {
              throw new Error("The published report record could not be confirmed.");
            }
            const resolvedId = String(finalReport.rows[0].report_id);
            await client.query(
              "UPDATE public.report_runs SET status='published',stage='published',report_id=$3,approved_by=$4,error_message=NULL,updated_at=now() WHERE org_id=$1 AND run_id=$2",
              [params.tenant.orgId, params.runId, resolvedId, approvalPayload.approverUserId],
            );
            return resolvedId;
          });

          return {
            status: "published" as const,
            runId: params.runId,
            reportId: published,
            summary,
          };
        },
      );
    } catch (error) {
      if (activeContext) {
        try {
          await step.do("record-sales-report-failure", async () => {
            await setRunState(
              activeContext!,
              params.runId,
              "failed",
              "failed",
              "Report generation failed. Ask an administrator to inspect the Worker logs.",
            );
            return { status: "failed" };
          });
        } catch {
          // Preserve the original Workflow failure.
        }
      }
      throw error;
    }
    });
  }
}
