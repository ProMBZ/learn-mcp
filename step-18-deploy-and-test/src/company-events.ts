import { DurableObject } from "cloudflare:workers";
import type {
  Env,
  TenantContext,
  TenantTier,
  TenantEnvelope,
  BusinessEventName,
} from "./types";
import { withTenantDatabase } from "./db";
import { postSignedWebhook } from "./webhook-security";
import { withSpan } from "./observability";
import { shouldCountOrderEvent, subscriptionBelongsToCompany } from "./event-contract";

const SYSTEM_USER_ID = "system:company-events";
const EVENT_PAGE_SIZE = 50;
const MAX_DELIVERY_ATTEMPTS = 5;
const MAX_RETRY_WINDOW_MS = 15 * 60 * 1000;

interface WakeMessage {
  tenant: TenantEnvelope;
  tier: TenantTier;
  eventNo: string;
  eventId: string;
}

interface CompanyWebhookSubscription {
  id: string;
  orgId: string;
  userId: string;
  name: BusinessEventName;
  url: string;
  secret: string;
  cursor: string;
  arguments: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  expiresAt: number | null;
  active: boolean;
  lastError: string | null;
}

interface MonthThresholdState {
  total: number;
  reached: boolean;
}

interface EventRow {
  event_no: string | number;
  event_id: string;
  event_name: BusinessEventName;
  occurred_at: Date | string;
  payload: Record<string, unknown>;
}

interface DeliveryRetry {
  count: number;
  firstAttemptAt: number;
  nextAttemptAt: number;
}

function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: { "cache-control": "no-store" },
  });
}

function validWakeMessage(value: unknown): value is WakeMessage {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Record<string, unknown>;
  const tenant = item.tenant as Record<string, unknown> | undefined;
  return (
    !!tenant &&
    typeof tenant.orgId === "string" &&
    tenant.orgId.length > 0 &&
    typeof tenant.userId === "string" &&
    typeof tenant.requestId === "string" &&
    (item.tier === "shared" || item.tier === "enterprise") &&
    typeof item.eventNo === "string" &&
    /^\d{1,20}$/.test(item.eventNo) &&
    typeof item.eventId === "string"
  );
}

export function calculateThresholdTransition(input: {
  previousTotal: number;
  orderTotal: number;
  threshold: number;
  alreadyReached: boolean;
}): { nextTotal: number; crossed: boolean } {
  const nextTotal = Math.round((input.previousTotal + input.orderTotal + Number.EPSILON) * 100) / 100;
  return {
    nextTotal,
    crossed:
      !input.alreadyReached &&
      input.threshold > 0 &&
      input.previousTotal < input.threshold &&
      nextTotal >= input.threshold,
  };
}

function contextFor(
  orgId: string,
  tier: TenantTier,
  requestId: string,
): TenantContext {
  return {
    userId: SYSTEM_USER_ID,
    orgId,
    role: "admin",
    tier,
    requestId,
  };
}

function toTier(value: string | undefined): TenantTier {
  return value === "enterprise" ? "enterprise" : "shared";
}

export class CompanyEvents extends DurableObject<Env> {
  private serialTail: Promise<void> = Promise.resolve();

  private serial<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.serialTail.then(operation, operation);
    this.serialTail = result.then(() => undefined, () => undefined);
    return result;
  }

  async fetch(request: Request): Promise<Response> {
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
    const url = new URL(request.url);

    try {
      const body: unknown = await request.json();
      if (url.pathname === "/accept-event") {
        return await this.serial(() => this.acceptEvent(body));
      }
      if (url.pathname === "/subscribe") {
        return await this.serial(() => this.upsertSubscription(body));
      }
      if (url.pathname === "/unsubscribe") {
        return await this.serial(() => this.removeSubscription(body));
      }
      return json({ error: "Unknown company event operation." }, 404);
    } catch (error) {
      console.error("Company event state operation failed", {
        operation: url.pathname,
        errorType: error instanceof Error ? error.name : "unknown",
      });
      return json(
        { error: error instanceof Error ? error.message : "Company event operation failed." },
        400,
      );
    }
  }

  private async bindCompany(orgId: string): Promise<void> {
    const known = await this.ctx.storage.get<string>("org-id");
    if (known && known !== orgId) {
      throw new Error("Company event state does not match the selected company.");
    }
    if (!known) await this.ctx.storage.put("org-id", orgId);
  }

  private async acceptEvent(value: unknown): Promise<Response> {
    if (!validWakeMessage(value)) return json({ error: "Malformed event wake-up message." }, 400);
    await this.bindCompany(value.tenant.orgId);

    const context = contextFor(
      value.tenant.orgId,
      value.tier,
      "event-wakeup:" + value.eventId,
    );
    const exists = await withTenantDatabase(context, async (client) => {
      const result = await client.query(
        "SELECT 1 FROM public.business_events WHERE org_id=$1 AND event_no=$2::bigint AND event_id=$3",
        [value.tenant.orgId, value.eventNo, value.eventId],
      );
      return result.rowCount === 1;
    });
    if (!exists) {
      // Outbox rows never point at caller-supplied payloads; poll remains backed by
      // the Postgres event log if an obsolete wake-up arrives.
      return json({ accepted: false, reason: "event_not_found" }, 200);
    }

    const drained = await this.drainThresholdEvents(context);
    await this.ctx.storage.setAlarm(Date.now() + 100);
    return json({ accepted: true, processed: drained.processed, more: drained.more });
  }

  private async drainThresholdEvents(
    context: TenantContext,
  ): Promise<{ processed: number; more: boolean }> {
    let cursor = await this.ctx.storage.get<string>("threshold-event-cursor") ?? "0";
    let processed = 0;

    for (;;) {
      const rows = await withTenantDatabase(context, async (client) => {
        const result = await client.query(
          "SELECT event_no,event_id,event_name,occurred_at,payload " +
            "FROM public.business_events WHERE org_id=$1 AND event_no>$2::bigint " +
            "ORDER BY event_no LIMIT $3",
          [context.orgId, cursor, EVENT_PAGE_SIZE],
        );
        return result.rows as EventRow[];
      });

      if (rows.length === 0) return { processed, more: false };

      for (const event of rows) {
        const nextCursor = String(event.event_no);

        if (event.event_name === "order.created") {
          const month = String(
            event.payload.month ??
              (event.occurred_at instanceof Date
                ? event.occurred_at.toISOString().slice(0, 7)
                : new Date(event.occurred_at).toISOString().slice(0, 7)),
          );
          const orderTotal = Number(event.payload.total ?? 0);
          const threshold = Number(event.payload.threshold ?? 0);
          if (
            !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) ||
            !Number.isFinite(orderTotal) ||
            orderTotal < 0 ||
            !Number.isFinite(threshold) ||
            threshold < 0
          ) {
            throw new Error("Order event does not contain valid threshold inputs.");
          }

          const stateKey = "month:" + month;
          const previous = (await this.ctx.storage.get<MonthThresholdState>(stateKey)) ?? {
            total: 0,
            reached: false,
          };
          const transition = calculateThresholdTransition({
            previousTotal: previous.total,
            orderTotal,
            threshold,
            alreadyReached: previous.reached,
          });

          if (transition.crossed) {
            await this.createThresholdEvent(
              context,
              month,
              transition.nextTotal,
              threshold,
              event.payload,
            );
          }

          await this.ctx.storage.transaction(async (transaction) => {
            await transaction.put(stateKey, {
              total: transition.nextTotal,
              reached: previous.reached || transition.crossed,
            } satisfies MonthThresholdState);
            await transaction.put("threshold-event-cursor", nextCursor);
          });
        } else {
          await this.ctx.storage.put("threshold-event-cursor", nextCursor);
        }

        cursor = nextCursor;
        processed += 1;
      }

      if (rows.length < EVENT_PAGE_SIZE) return { processed, more: false };
      // Bound one DO activation; the alarm continues from the persisted sequence.
      await this.ctx.storage.setAlarm(Date.now() + 100);
      return { processed, more: true };
    }
  }

  private async createThresholdEvent(
    context: TenantContext,
    month: string,
    total: number,
    threshold: number,
    orderPayload: Record<string, unknown>,
  ): Promise<void> {
    const eventId = crypto.randomUUID();
    await withTenantDatabase(context, async (client) => {
      const notice = await client.query(
        "INSERT INTO public.monthly_threshold_notices(org_id,period_month,event_id) " +
          "VALUES($1,$2::date,$3) ON CONFLICT(org_id,period_month) DO NOTHING RETURNING event_id",
        [context.orgId, month + "-01", eventId],
      );
      if (!notice.rowCount) return;

      const payload = {
        month,
        total: Number(total.toFixed(2)),
        threshold: Number(threshold.toFixed(2)),
        currency: String(orderPayload.currency ?? "USD"),
      };
      await client.query(
        "INSERT INTO public.business_events(org_id,event_id,event_name,occurred_at,payload) " +
          "VALUES($1,$2,'sales.threshold_reached',now(),$3::jsonb)",
        [context.orgId, eventId, JSON.stringify(payload)],
      );
      await client.query(
        "INSERT INTO public.event_outbox(org_id,event_id) VALUES($1,$2)",
        [context.orgId, eventId],
      );
    });
  }

  private async upsertSubscription(value: unknown): Promise<Response> {
    if (typeof value !== "object" || value === null) {
      return json({ error: "Invalid subscription." }, 400);
    }
    const input = value as Record<string, unknown>;
    if (
      typeof input.orgId !== "string" ||
      typeof input.userId !== "string" ||
      typeof input.id !== "string" ||
      typeof input.name !== "string" ||
      typeof input.url !== "string" ||
      typeof input.secret !== "string" ||
      typeof input.cursor !== "string" ||
      !(input.expiresAt === null || typeof input.expiresAt === "number")
    ) {
      return json({ error: "Invalid subscription fields." }, 400);
    }
    if (input.name !== "order.created" && input.name !== "sales.threshold_reached") {
      return json({ error: "Unsupported event name." }, 400);
    }
    await this.bindCompany(input.orgId);

    const key = "sub:" + input.id;
    const previous = await this.ctx.storage.get<CompanyWebhookSubscription>(key);
    const nextCursor =
      previous && Number(previous.cursor) > Number(input.cursor)
        ? previous.cursor
        : input.cursor;
    const stored: CompanyWebhookSubscription = {
      id: input.id,
      orgId: input.orgId,
      userId: input.userId,
      name: input.name,
      url: input.url,
      secret: input.secret,
      cursor: nextCursor,
      arguments:
        typeof input.arguments === "object" && input.arguments !== null
          ? (input.arguments as Record<string, unknown>)
          : {},
      createdAt: previous?.createdAt ?? new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      expiresAt: input.expiresAt as number | null,
      active: true,
      lastError: null,
    };
    if (previous && (previous.userId !== stored.userId || previous.orgId !== stored.orgId)) {
      throw new Error("Subscription identity mismatch.");
    }

    await this.ctx.storage.put(key, stored);
    await this.ctx.storage.setAlarm(Date.now() + 100);
    return json({
      id: stored.id,
      cursor: stored.cursor,
      refreshBefore: stored.expiresAt === null ? null : new Date(stored.expiresAt).toISOString(),
      truncated: Boolean(input.truncated),
      deliveryStatus: { active: stored.active, lastError: null },
    });
  }

  private async removeSubscription(value: unknown): Promise<Response> {
    if (typeof value !== "object" || value === null) {
      return json({ error: "Invalid unsubscribe request." }, 400);
    }
    const input = value as Record<string, unknown>;
    if (
      typeof input.orgId !== "string" ||
      typeof input.userId !== "string" ||
      typeof input.id !== "string"
    ) {
      return json({ error: "Invalid unsubscribe fields." }, 400);
    }
    await this.bindCompany(input.orgId);
    const key = "sub:" + input.id;
    const subscription = await this.ctx.storage.get<CompanyWebhookSubscription>(key);
    if (!subscription || subscription.userId !== input.userId || subscription.orgId !== input.orgId) {
      return json({ removed: false });
    }
    await this.ctx.storage.delete(key);
    await this.ctx.storage.delete("retry:" + input.id);
    await this.refreshAlarmSchedule();
    return json({ removed: true });
  }

  async alarm(): Promise<void> {
    await withSpan("durable_object.company_events.alarm", {
      "durable_object.class": "CompanyEvents",
    }, async () => this.serial(async () => {
      const orgId = await this.ctx.storage.get<string>("org-id");
      if (!orgId) return;
      const tierRow = await this.env.AUTH_DB.prepare(
        "SELECT tier FROM gearstock_tenant_tiers WHERE org_id=?1",
      ).bind(orgId).first<{ tier: string }>();
      const context = contextFor(orgId, toTier(tierRow?.tier), "event-alarm:" + crypto.randomUUID());
      await this.drainThresholdEvents(context);
      await this.processPendingDeliveries();
    }));
  }

  private async processPendingDeliveries(): Promise<void> {
    const orgId = await this.ctx.storage.get<string>("org-id");
    if (!orgId) return;

    const tierRow = await this.env.AUTH_DB.prepare(
      "SELECT tier FROM gearstock_tenant_tiers WHERE org_id=?1",
    ).bind(orgId).first<{ tier: string }>();
    const tier: TenantTier = toTier(tierRow?.tier);
    const context = contextFor(orgId, tier, "company-events:" + crypto.randomUUID());
    const subscriptions = await this.ctx.storage.list<CompanyWebhookSubscription>({
      prefix: "sub:",
    });

    let nextAlarm: number | null = null;
    let moreWork = false;

    for (const [key, subscription] of subscriptions) {
      if (subscription.expiresAt !== null && subscription.expiresAt <= Date.now()) {
        await this.ctx.storage.delete(key);
        await this.ctx.storage.delete("retry:" + subscription.id);
        continue;
      }
      if (!subscription.active) continue;
      if (!subscriptionBelongsToCompany(subscription.orgId, orgId)) {
        await this.ctx.storage.delete(key);
        continue;
      }

      const member = await this.env.AUTH_DB.prepare(
        'SELECT 1 AS member FROM member WHERE "organizationId"=?1 AND "userId"=?2 LIMIT 1',
      ).bind(orgId, subscription.userId).first<{ member: number }>();
      if (!member) {
        await this.ctx.storage.delete(key);
        await this.ctx.storage.delete("retry:" + subscription.id);
        continue;
      }

      const rows = await withTenantDatabase(context, async (client) => {
        const result = await client.query(
          "SELECT event_no,event_id,event_name,occurred_at,payload " +
            "FROM public.business_events WHERE org_id=$1 AND event_no>$2::bigint " +
            "ORDER BY event_no LIMIT $3",
          [orgId, subscription.cursor, EVENT_PAGE_SIZE],
        );
        return result.rows as EventRow[];
      });

      let cursor = Number(subscription.cursor);
      let blocked = false;
      for (const row of rows) {
        const eventNo = String(row.event_no);
        if (row.event_name === subscription.name) {
          const currentMember = await this.env.AUTH_DB.prepare(
            'SELECT 1 AS member FROM member WHERE "organizationId"=?1 AND "userId"=?2 LIMIT 1',
          ).bind(orgId, subscription.userId).first<{ member: number }>();
          if (!currentMember) {
            await this.ctx.storage.delete(key);
            await this.ctx.storage.delete("retry:" + subscription.id + ":" + eventNo);
            blocked = true;
            break;
          }
          const retryKey = "retry:" + subscription.id + ":" + eventNo;
          const retry =
            (await this.ctx.storage.get<DeliveryRetry>(retryKey)) ?? {
              count: 0,
              firstAttemptAt: Date.now(),
              nextAttemptAt: Date.now(),
            };
          if (retry.nextAttemptAt > Date.now()) {
            nextAlarm = nextAlarm === null
              ? retry.nextAttemptAt
              : Math.min(nextAlarm, retry.nextAttemptAt);
            blocked = true;
            break;
          }

          const data =
            typeof row.payload === "object" && row.payload !== null
              ? row.payload
              : {};
          const attempt = await postSignedWebhook({
            subscriptionId: subscription.id,
            url: subscription.url,
            secret: subscription.secret,
            body: {
              eventId: String(row.event_id),
              name: row.event_name,
              timestamp: row.occurred_at instanceof Date
                ? row.occurred_at.toISOString()
                : new Date(row.occurred_at).toISOString(),
              data,
              cursor: eventNo,
            },
          });

          if (attempt.kind === "retry") {
            const count = retry.count + 1;
            const elapsed = Date.now() - retry.firstAttemptAt;
            if (count < MAX_DELIVERY_ATTEMPTS && elapsed < MAX_RETRY_WINDOW_MS) {
              const delay = Math.min(60_000, 1000 * 2 ** count);
              const updated: DeliveryRetry = {
                count,
                firstAttemptAt: retry.firstAttemptAt,
                nextAttemptAt: Date.now() + delay,
              };
              await this.ctx.storage.put(retryKey, updated);
              nextAlarm = nextAlarm === null
                ? updated.nextAttemptAt
                : Math.min(nextAlarm, updated.nextAttemptAt);
              blocked = true;
              break;
            }
            subscription.lastError = "delivery_retry_window_exhausted";
            await this.ctx.storage.delete(retryKey);
          } else if (attempt.kind === "permanent") {
            subscription.lastError = attempt.reason;
            if (attempt.reason === "webhook_redirect_rejected") {
              subscription.active = false;
            }
            await this.ctx.storage.delete(retryKey);
          } else {
            subscription.lastError = null;
            await this.ctx.storage.delete(retryKey);
          }
        }
        subscription.cursor = eventNo;
        subscription.updatedAt = new Date().toISOString();
        await this.ctx.storage.put(key, subscription);
        if (!subscription.active) {
          blocked = true;
          break;
        }
      }

      if (!blocked && rows.length === EVENT_PAGE_SIZE) {
        moreWork = true;
      }
      if (subscription.expiresAt !== null) {
        nextAlarm = nextAlarm === null
          ? subscription.expiresAt
          : Math.min(nextAlarm, subscription.expiresAt);
      }
    }

    if (moreWork) nextAlarm = Date.now() + 100;
    if (nextAlarm !== null) {
      await this.ctx.storage.setAlarm(Math.max(Date.now() + 100, nextAlarm));
    } else {
      await this.ctx.storage.deleteAlarm();
    }
  }

  private async refreshAlarmSchedule(): Promise<void> {
    const subscriptions = await this.ctx.storage.list<CompanyWebhookSubscription>({
      prefix: "sub:",
    });
    const expiries = [...subscriptions.values()]
      .filter((subscription) => subscription.active && subscription.expiresAt !== null)
      .map((subscription) => subscription.expiresAt as number);
    if (expiries.length > 0) {
      await this.ctx.storage.setAlarm(Math.min(...expiries));
    } else {
      await this.ctx.storage.deleteAlarm();
    }
  }
}
