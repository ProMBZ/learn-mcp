import { describe, expect, it } from "vitest";
import {
  canImportOrders,
  validEnvelope,
  validMessage,
} from "../src/order-import-queue";
import { validateOrderImportRow } from "../src/order-import-csv";

const tenant = {
  orgId: "company-1",
  userId: "user-1",
  requestId: "req-1",
};

describe("order import authority and queue envelope", () => {
  it("allows only current company owners and admins to import", () => {
    expect(canImportOrders("owner")).toBe(true);
    expect(canImportOrders("admin")).toBe(true);
    expect(canImportOrders("member")).toBe(false);
    expect(canImportOrders(undefined)).toBe(false);
    expect(canImportOrders("")).toBe(false);
  });

  it("requires the tenant envelope on every queue message", () => {
    expect(validEnvelope(tenant)).toBe(true);
    expect(validEnvelope({ orgId: "company-1", userId: "", requestId: "req-1" })).toBe(false);
    expect(validEnvelope({ orgId: "company-1", userId: "user-1" })).toBe(false);
  });

  it("rejects malformed, oversized and tenant-less queue messages", () => {
    const valid = {
      tenant,
      importId: "45df7e15-5408-4a9a-a77f-1a52a0ed7ac1",
      rows: [{
        rowNumber: 2,
        values: ["ord-1", "2026-11-15", "open", "cust-1", "prod-1", "1", "10.00"],
      }],
    };
    expect(validMessage(valid)).toBe(true);
    expect(validMessage({ ...valid, tenant: undefined })).toBe(false);
    expect(validMessage({ ...valid, importId: "not-a-uuid" })).toBe(false);
    expect(validMessage({
      ...valid,
      rows: [{ rowNumber: 2, values: ["x"] }],
    })).toBe(true);
    expect(
      validateOrderImportRow({ rowNumber: 2, values: ["x"] }),
    ).toEqual({ ok: false, reason: "Expected exactly seven columns." });
    expect(validMessage({
      ...valid,
      rows: [{ rowNumber: 2, values: ["x", "x", "x", "x", "x", "x", "x".repeat(501)] }],
    })).toBe(false);
  });
});
