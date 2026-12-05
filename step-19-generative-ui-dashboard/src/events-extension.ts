import { env } from "cloudflare:workers";
import {
  ProtocolError,
  type ServerCapabilities,
  type ServerContext,
} from "@modelcontextprotocol/server";
import type { McpServer } from "@modelcontextprotocol/server";
import { getMcpAuthContext } from "agents/mcp/server";
import { z } from "zod";
import { withTenantDatabase } from "./db";
import {
  EVENTS_EXTENSION_ID,
  isBusinessEventName,
  makeEventOccurrence,
  parseEventCursor,
} from "./event-contract";
import { validatePublicHttpsWebhookUrl, isValidWebhookSecret } from "./webhook-security";
import { hasScope, markUntrustedBusinessFields } from "./security-utils";
import type {
  BusinessEventName,
  TenantContext,
} from "./types";

const MAX_EVENTS_PER_POLL = 100;
const DEFAULT_POLL_INTERVAL_MS = 15000;
const DEFAULT_SUBSCRIPTION_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_SUBSCRIPTION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MIN_SUBSCRIPTION_TTL_MS = 5 * 60 * 1000;

const eventNameSchema = z.enum(["order.created", "sales.threshold_reached"]);

const descriptors: Array<Record<string, unknown>> = [
  {
    name: "order.created",
    description:
      "A sales order was created in this company. The payload includes the order ID, display name, total, currency and line count; it does not include customer contact details.",
    delivery: ["poll", "webhook"],
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    payloadSchema: {
      type: "object",
      properties: {
        orderId: { type: "string" },
        customerName: { type: "string" },
        total: { type: "number" },
        currency: { type: "string" },
        itemCount: { type: "integer" },
        month: { type: "string" },
        threshold: { type: "number" },
      },
      required: ["orderId", "customerName", "total", "currency", "itemCount", "month"],
      additionalProperties: false,
    },
  },
  {
    name: "sales.threshold_reached",
    description:
      "Monthly company sales first reached or exceeded the configured sales threshold.",
    delivery: ["poll", "webhook"],
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    payloadSchema: {
      type: "object",
      properties: {
        month: { type: "string" },
        total: { type: "number" },
        threshold: { type: "number" },
        currency: { type: "string" },
      },
      required: ["month", "total", "threshold", "currency"],
      additionalProperties: false,
    },
  },
];

function identity(): TenantContext {
  const value = getMcpAuthContext()?.props as TenantContext | undefined;
  if (!value?.userId || !value.orgId) {
    throw new ProtocolError(-32602, "Missing verified GearStock identity.");
  }
  return value;
}

function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  const object = value as Record<string, unknown>;
  return "{" + Object.keys(object).sort().map((key) =>
    JSON.stringify(key) + ":" + canonical(object[key])
  ).join(",") + "}";
}

async function subscriptionIdFor(
  orgId: string,
  userId: string,
  name: BusinessEventName,
  url: string,
  args: Record<string, unknown>,
): Promise<string> {
  const value = [orgId, userId, name, url, canonical(args)].join("|");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return "sub_" + Array.from(new Uint8Array(digest))
    .slice(0, 20)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function parseTtl(value: number | null | undefined): number | null {
  if (value === null) return null;
  const requested = value === undefined ? DEFAULT_SUBSCRIPTION_TTL_MS : value;
  if (!Number.isSafeInteger(requested) || requested < 1) {
    throw new ProtocolError(-32602, "ttlMs must be a positive integer or null.");
  }
  return Math.max(
    MIN_SUBSCRIPTION_TTL_MS,
    Math.min(MAX_SUBSCRIPTION_TTL_MS, requested),
  );
}

async function latestEventCursor(user: TenantContext): Promise<number> {
  return withTenantDatabase(user, async (client) => {
    const result = await client.query(
      "SELECT COALESCE(MAX(event_no),0)::text AS cursor FROM public.business_events WHERE org_id=$1",
      [user.orgId],
    );
    return Number(result.rows[0]?.cursor ?? 0);
  });
}

async function applyReplayFloor(
  user: TenantContext,
  cursor: number,
  maxAgeMs: number | undefined,
): Promise<{ cursor: number; truncated: boolean }> {
  if (maxAgeMs === undefined) return { cursor, truncated: false };
  if (!Number.isSafeInteger(maxAgeMs) || maxAgeMs < 1) {
    throw new ProtocolError(-32602, "maxAgeMs must be a positive integer.");
  }

  const floor = new Date(Date.now() - Math.min(maxAgeMs, 30 * 24 * 60 * 60 * 1000));
  const floorCursor = await withTenantDatabase(user, async (client) => {
    const result = await client.query(
      "WITH recent AS (" +
        " SELECT MIN(event_no) AS first_recent FROM public.business_events " +
        " WHERE org_id=$1 AND occurred_at >= $2" +
        "), latest AS (" +
        " SELECT COALESCE(MAX(event_no),0) AS latest FROM public.business_events WHERE org_id=$1" +
        ") " +
        "SELECT CASE WHEN recent.first_recent IS NULL THEN latest.latest " +
        "ELSE GREATEST(0, recent.first_recent-1) END::text AS cursor " +
        "FROM recent CROSS JOIN latest",
      [user.orgId, floor.toISOString()],
    );
    return Number(result.rows[0]?.cursor ?? 0);
  });

  return {
    cursor: Math.max(cursor, floorCursor),
    truncated: floorCursor > cursor,
  };
}

function eventData(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return {};
  }
  return markUntrustedBusinessFields(value) as Record<string, unknown>;
}

function schemaError(message: string): never {
  throw new ProtocolError(-32602, message);
}

function requireWriteScope(context: ServerContext): void {
  if (!hasScope(context.http?.authInfo?.scopes, "mcp:write")) {
    throw new ProtocolError(-32602, "The mcp:write scope is required to manage event subscriptions.");
  }
}

export function registerEventsExtension(server: McpServer): void {
  server.server.registerCapabilities({
    extensions: {
      [EVENTS_EXTENSION_ID]: { listChanged: false },
    },
  } as ServerCapabilities);

  server.server.setRequestHandler(
    "events/list",
    {
      params: z.object({ cursor: z.string().nullable().optional() }),
      result: z.object({
        resultType: z.literal("complete"),
        events: z.array(z.record(z.string(), z.unknown())),
        nextCursor: z.string().optional(),
      }),
    },
    async () => ({
      resultType: "complete" as const,
      events: descriptors,
    }),
  );

  server.server.setRequestHandler(
    "events/poll",
    {
      params: z.object({
        name: eventNameSchema,
        arguments: z.record(z.string(), z.unknown()).optional(),
        cursor: z.string().nullable().optional(),
        maxAgeMs: z.number().int().positive().optional(),
        maxEvents: z.number().int().min(1).max(MAX_EVENTS_PER_POLL).optional(),
      }),
      result: z.object({
        resultType: z.literal("complete"),
        events: z.array(z.record(z.string(), z.unknown())),
        cursor: z.string(),
        truncated: z.boolean(),
        hasMore: z.boolean(),
        nextPollMs: z.number().int(),
      }),
    },
    async ({ name, cursor: suppliedCursor, maxAgeMs, maxEvents }) => {
      if (!isBusinessEventName(name)) schemaError("Unknown event name.");
      const user = identity();
      const latest = await latestEventCursor(user);
      let parsed: number | null;
      try {
        parsed = parseEventCursor(suppliedCursor);
      } catch {
        schemaError("Event cursor must be a non-negative integer string.");
      }
      if (parsed === null) {
        return {
          resultType: "complete" as const,
          events: [],
          cursor: String(latest),
          truncated: false,
          hasMore: false,
          nextPollMs: DEFAULT_POLL_INTERVAL_MS,
        };
      }
      if (parsed > latest) schemaError("Event cursor is ahead of this company's event log.");

      const floor = await applyReplayFloor(user, parsed, maxAgeMs);
      const effectiveCursor = floor.cursor;
      const limit = maxEvents ?? 50;
      const result = await withTenantDatabase(user, async (client) => {
        const rows = await client.query(
          "SELECT event_no,event_id,event_name,occurred_at,payload " +
            "FROM public.business_events WHERE org_id=$1 AND event_no>$2::bigint AND event_name=$3 " +
            "ORDER BY event_no LIMIT $4",
          [user.orgId, String(effectiveCursor), name, limit + 1],
        );
        return rows.rows as Array<{
          event_no: string | number;
          event_id: string;
          event_name: BusinessEventName;
          occurred_at: Date | string;
          payload: unknown;
        }>;
      });
      const hasMore = result.length > limit;
      const rows = result.slice(0, limit);
      const events = rows.map((row) => makeEventOccurrence({
        eventNo: row.event_no,
        eventId: String(row.event_id),
        name: row.event_name,
        timestamp: row.occurred_at,
        data: eventData(row.payload),
      }));
      const responseCursor = hasMore && rows.length > 0
        ? String(rows[rows.length - 1].event_no)
        : String(latest);
      return {
        resultType: "complete" as const,
        events,
        cursor: responseCursor,
        truncated: floor.truncated,
        hasMore,
        nextPollMs: hasMore ? 0 : DEFAULT_POLL_INTERVAL_MS,
      };
    },
  );

  server.server.setRequestHandler(
    "events/subscribe",
    {
      params: z.object({
        name: eventNameSchema,
        arguments: z.record(z.string(), z.unknown()).optional(),
        delivery: z.object({
          mode: z.literal("webhook"),
          url: z.string().url().max(2048),
          secret: z.string().min(1).max(256),
        }),
        cursor: z.string().nullable().optional(),
        maxAgeMs: z.number().int().positive().optional(),
        ttlMs: z.number().int().positive().nullable().optional(),
      }),
      result: z.object({
        resultType: z.literal("complete"),
        id: z.string(),
        refreshBefore: z.string().nullable(),
        cursor: z.string(),
        truncated: z.boolean(),
      }),
    },
    async ({ name, arguments: args = {}, delivery, cursor: suppliedCursor, maxAgeMs, ttlMs }, context) => {
      requireWriteScope(context);
      const user = identity();
      if (Object.keys(args).length > 0) {
        schemaError("These GearStock event types do not accept subscription filters yet.");
      }
      if (!isValidWebhookSecret(delivery.secret)) {
        schemaError("Webhook secret must be whsec_ followed by base64-encoded 24 to 64 random bytes.");
      }
      try {
        await validatePublicHttpsWebhookUrl(delivery.url);
      } catch (error) {
        schemaError(error instanceof Error ? error.message : "Webhook URL is not allowed.");
      }

      const latest = await latestEventCursor(user);
      let parsedCursor: number | null;
      try {
        parsedCursor = parseEventCursor(suppliedCursor);
      } catch {
        schemaError("Event cursor must be a non-negative integer string.");
      }
      const cursor = parsedCursor === null ? latest : parsedCursor;
      if (cursor > latest) schemaError("Event cursor is ahead of this company's event log.");
      const replay = await applyReplayFloor(user, cursor, maxAgeMs);
      const ttl = parseTtl(ttlMs);
      const expiresAt = ttl === null ? null : Date.now() + ttl;
      const id = await subscriptionIdFor(
        user.orgId,
        user.userId,
        name,
        delivery.url,
        args,
      );
      const doId = env.COMPANY_EVENTS.idFromName("org:" + user.orgId);
      const stub = env.COMPANY_EVENTS.get(doId);
      const response = await stub.fetch("https://company-events.internal/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          orgId: user.orgId,
          userId: user.userId,
          id,
          name,
          url: delivery.url,
          secret: delivery.secret,
          cursor: String(replay.cursor),
          expiresAt,
          arguments: args,
          truncated: replay.truncated,
        }),
      });
      if (!response.ok) schemaError("Could not persist the webhook subscription.");
      const stored = (await response.json()) as {
        id: string;
        refreshBefore: string | null;
        cursor: string;
        truncated: boolean;
      };
      return {
        resultType: "complete" as const,
        id: stored.id,
        refreshBefore: stored.refreshBefore,
        cursor: stored.cursor,
        truncated: stored.truncated,
      };
    },
  );

  server.server.setRequestHandler(
    "events/unsubscribe",
    {
      params: z.object({
        name: eventNameSchema,
        arguments: z.record(z.string(), z.unknown()).optional(),
        delivery: z.object({ url: z.string().url().max(2048) }),
      }),
      result: z.object({ resultType: z.literal("complete") }),
    },
    async ({ name, arguments: args = {}, delivery }, context) => {
      requireWriteScope(context);
      const user = identity();
      if (Object.keys(args).length > 0) {
        schemaError("These GearStock event types do not accept subscription filters yet.");
      }
      const id = await subscriptionIdFor(
        user.orgId,
        user.userId,
        name,
        delivery.url,
        args,
      );
      const doId = env.COMPANY_EVENTS.idFromName("org:" + user.orgId);
      const stub = env.COMPANY_EVENTS.get(doId);
      const response = await stub.fetch("https://company-events.internal/unsubscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ orgId: user.orgId, userId: user.userId, id }),
      });
      if (!response.ok) {
        throw new ProtocolError(-32603, "Could not remove the webhook subscription.");
      }
      return { resultType: "complete" as const };
    },
  );
}
