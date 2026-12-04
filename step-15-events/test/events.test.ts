import { describe, expect, it } from "vitest";
import {
  isEventDispatchMessage,
  belongsToCompany,
} from "../src/outbox";

const validMessage = {
  tenant: {
    orgId: "org-a",
    userId: "system:event-outbox-publisher",
    requestId: "event-1",
  },
  tier: "shared",
  eventNo: "20",
  eventId: "45df7e15-5408-4a9a-a77f-1a52a0ed7ac1",
};

describe("event outbox envelope", () => {
  it("accepts a well-formed tenant-scoped event message", () => {
    expect(isEventDispatchMessage(validMessage)).toBe(true);
  });

  it("rejects missing tenant context and malformed sequence IDs", () => {
    expect(isEventDispatchMessage({ ...validMessage, tenant: undefined })).toBe(false);
    expect(isEventDispatchMessage({ ...validMessage, eventNo: "-1" })).toBe(false);
  });

  it("does not deliver a company's event to another company", () => {
    expect(belongsToCompany(validMessage.tenant.orgId, "org-a")).toBe(true);
    expect(belongsToCompany(validMessage.tenant.orgId, "org-b")).toBe(false);
  });
});
