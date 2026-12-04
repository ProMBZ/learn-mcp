import type {
  BusinessEvent,
  BusinessEventName,
  EventDispatchMessage,
} from "./types";

export const EVENTS_EXTENSION_ID = "io.modelcontextprotocol/events";
export const EVENT_NAMES = ["order.created", "sales.threshold_reached"] as const;

export function isBusinessEventName(value: string): value is BusinessEventName {
  return value === "order.created" || value === "sales.threshold_reached";
}

export function parseEventCursor(value: string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (!/^\d{1,20}$/.test(value)) throw new Error("Event cursor must be an unsigned integer string.");
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new Error("Event cursor is outside the supported range.");
  }
  return parsed;
}

export function makeEventOccurrence(input: {
  eventNo: string | number;
  eventId: string;
  name: BusinessEventName;
  timestamp: Date | string;
  data: Record<string, unknown>;
}): BusinessEvent {
  return {
    eventNo: String(input.eventNo),
    eventId: input.eventId,
    name: input.name,
    timestamp: input.timestamp instanceof Date
      ? input.timestamp.toISOString()
      : new Date(input.timestamp).toISOString(),
    data: input.data,
    cursor: String(input.eventNo),
  };
}

export function validEventDispatchMessage(value: unknown): value is EventDispatchMessage {
  if (typeof value !== "object" || value === null) return false;
  const message = value as Record<string, unknown>;
  const tenant = message.tenant as Record<string, unknown> | undefined;
  return (
    !!tenant &&
    typeof tenant.orgId === "string" &&
    tenant.orgId.length > 0 &&
    typeof tenant.userId === "string" &&
    typeof tenant.requestId === "string" &&
    (message.tier === "shared" || message.tier === "enterprise") &&
    typeof message.eventNo === "string" &&
    /^\d{1,20}$/.test(message.eventNo) &&
    typeof message.eventId === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(message.eventId)
  );
}

export function shouldCountOrderEvent(alreadySeen: boolean): boolean {
  return !alreadySeen;
}

export function subscriptionBelongsToCompany(
  subscriptionOrgId: string,
  callerOrgId: string,
): boolean {
  return subscriptionOrgId === callerOrgId;
}
