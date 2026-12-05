import { describe, expect, it } from "vitest";
import {
  validEventDispatchMessage,
  shouldCountOrderEvent,
  subscriptionBelongsToCompany,
} from "../src/event-contract";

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
    expect(validEventDispatchMessage(validMessage)).toBe(true);
  });

  it("rejects missing tenant context and malformed sequence IDs", () => {
    expect(validEventDispatchMessage({ ...validMessage, tenant: undefined })).toBe(false);
    expect(validEventDispatchMessage({ ...validMessage, eventNo: "-1" })).toBe(false);
  });

  it("does not deliver a company's event to another company", () => {
    expect(subscriptionBelongsToCompany("org-a", "org-a")).toBe(true);
    expect(subscriptionBelongsToCompany("org-a", "org-b")).toBe(false);
  });
});
