import { describe, expect, it } from "vitest";
import { canApproveSalesReport } from "../src/sales-report-tools";

describe("sales report approval authority", () => {
  it("allows only current company owners and admins to approve publication", () => {
    expect(canApproveSalesReport("owner")).toBe(true);
    expect(canApproveSalesReport("admin")).toBe(true);
    expect(canApproveSalesReport("member")).toBe(false);
    expect(canApproveSalesReport(null)).toBe(false);
    expect(canApproveSalesReport(undefined)).toBe(false);
  });
});
