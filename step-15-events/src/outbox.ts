import type {
  Env,
  EventDispatchMessage,
  TenantContext,
  TenantEnvelope,
  TenantTier,
} from "./types";
import { withTenantDatabase } from "./db";

const SYSTEM_USER_ID = "system:event-outbox-publisher";
const OUTBOX_BATCH_SIZE = 50;

interface PendingOutboxRow {
  event_no: string | number;
  event_id: string;
}

interface TenantRow {
  org_id: string;
  tier: string;
}

function serviceContext(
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

function toTier(value: string): TenantTier {
  return value === "enterprise" ? "enterprise" : "shared";
}

function envelope(orgId: string, requestId: string): TenantEnvelope {
  return {
    orgId,
    userId: SYSTEM_USER_ID,
    requestId,
  };
}

export function isEventDispatchMessage(value: unknown): value is EventDispatchMessage {
  if (typeof value !== "object" || value === null) return false;
  const message = value as Record<string, unknown>;
  const tenant = message.tenant;
  return (
    typeof tenant === "object" &&
    tenant !== null &&
    typeof (tenant as Record<string, unknown>).orgId === "string" &&
    (tenant as Record<string, unknown>).orgId !== "" &&
    typeof (tenant as Record<string, unknown>).userId === "string" &&
    typeof (tenant as Record<string, unknown>).requestId === "string" &&
    (message.tier === "shared" || message.tier === "enterprise") &&
    typeof message.eventNo === "string" &&
    /^\d{1,20}$/.test(message.eventNo) &&
    typeof message.eventId === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(message.eventId)
  );
}

export function belongsToCompany(
  message: EventDispatchMessage,
  orgId: string,
): boolean {
  return message.tenant.orgId === orgId;
}

export async function publishPendingEvents(env: Env): Promise<void> {
  const tenantResult = await env.AUTH_DB.prepare(
    "SELECT o.id AS org_id, COALESCE(t.tier,'shared') AS tier " +
      "FROM organization o LEFT JOIN gearstock_tenant_tiers t ON t.org_id=o.id " +
      "ORDER BY o.id",
  ).all<TenantRow>();

  for (const tenant of tenantResult.results ?? []) {
    const tier = toTier(tenant.tier);
    const context = serviceContext(
      tenant.org_id,
      tier,
      "outbox:" + crypto.randomUUID(),
    );

    try {
      const rows = await withTenantDatabase(context, async (client) => {
        const result = await client.query(
          "SELECT e.event_no,e.event_id " +
            "FROM public.event_outbox o " +
            "JOIN public.business_events e USING(org_id,event_id) " +
            "WHERE o.org_id=$1 AND o.queued_at IS NULL AND o.dead_lettered_at IS NULL " +
            "ORDER BY e.event_no LIMIT $2",
          [tenant.org_id, OUTBOX_BATCH_SIZE],
        );
        return result.rows as PendingOutboxRow[];
      });

      if (rows.length === 0) continue;

      const messages = rows.map((row) => ({
        body: {
          tenant: envelope(tenant.org_id, "event:" + String(row.event_id)),
          tier,
          eventNo: String(row.event_no),
          eventId: String(row.event_id),
        } satisfies EventDispatchMessage,
      }));

      // A failed send leaves queued_at NULL; the next scheduled sweep retries it.
      await env.EVENTS_DISPATCH.sendBatch(messages);

      const eventIds = rows.map((row) => String(row.event_id));
      await withTenantDatabase(context, async (client) => {
        await client.query(
          "UPDATE public.event_outbox SET queued_at=now(),attempt_count=attempt_count+1 " +
            "WHERE org_id=$1 AND event_id=ANY($2::uuid[]) AND queued_at IS NULL",
          [tenant.org_id, eventIds],
        );
      });
    } catch (error) {
      console.error("Event outbox publish failed", {
        orgId: tenant.org_id,
        errorType: error instanceof Error ? error.name : "unknown",
      });
      // Do not throw for one tenant; continue publishing other tenants.
    }
  }
}

async function markDeadLetter(
  message: EventDispatchMessage,
  reason: string,
): Promise<void> {
  const context = serviceContext(
    message.tenant.orgId,
    message.tier,
    "dead-letter:" + message.eventId,
  );
  await withTenantDatabase(context, async (client) => {
    await client.query(
      "UPDATE public.event_outbox SET dead_lettered_at=now(),last_error=$3 " +
        "WHERE org_id=$1 AND event_id=$2",
      [message.tenant.orgId, message.eventId, reason.slice(0, 300)],
    );
  });
}

async function deliverWakeup(
  message: EventDispatchMessage,
  env: Env,
): Promise<void> {
  const id = env.COMPANY_EVENTS.idFromName("org:" + message.tenant.orgId);
  const stub = env.COMPANY_EVENTS.get(id);
  const response = await stub.fetch("https://company-events.internal/accept-event", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(message),
  });
  if (!response.ok) {
    throw new Error("Company event consumer returned " + response.status + ".");
  }
}

export async function consumeEventDispatchBatch(
  batch: MessageBatch<EventDispatchMessage>,
  env: Env,
): Promise<void> {
  for (const message of batch.messages) {
    if (!isEventDispatchMessage(message.body)) {
      console.error("Discarding malformed event dispatch message.");
      message.ack();
      continue;
    }
    try {
      await deliverWakeup(message.body, env);
      message.ack();
    } catch (error) {
      console.error("Event dispatch will be retried", {
        eventId: message.body.eventId,
        errorType: error instanceof Error ? error.name : "unknown",
      });
      message.retry({ delaySeconds: 30 });
    }
  }
}

export async function consumeEventDeadLetterBatch(
  batch: MessageBatch<EventDispatchMessage>,
  _env: Env,
): Promise<void> {
  for (const message of batch.messages) {
    if (!isEventDispatchMessage(message.body)) {
      message.ack();
      continue;
    }
    try {
      await markDeadLetter(
        message.body,
        "Cloudflare Queue delivery exhausted its configured retries.",
      );
      message.ack();
    } catch (error) {
      console.error("Could not mark event outbox dead letter", {
        eventId: message.body.eventId,
        errorType: error instanceof Error ? error.name : "unknown",
      });
      message.retry({ delaySeconds: 60 });
    }
  }
}
