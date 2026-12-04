import { describe, expect, it } from "vitest";
import { canImportOrders } from "../src/order-import-queue";

describe("order import authority", () => {
  it("allows only current company owners and admins to import", () => {
    expect(canImportOrders("owner")).toBe(true);
    expect(canImportOrders("admin")).toBe(true);
    expect(canImportOrders("member")).toBe(false);
    expect(canImportOrders(undefined)).toBe(false);
    expect(canImportOrders("")).toBe(false);
  });
});
