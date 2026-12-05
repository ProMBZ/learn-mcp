import { describe, expect, it } from "vitest";
import { validateSalesReportPeriod } from "../src/sales-report-aggregate";

describe("sales report date range", () => {
  it("accepts a real inclusive-start, exclusive-end one-year period", () => {
    expect(validateSalesReportPeriod("2026-01-01", "2027-01-01")).toEqual({ ok: true });
  });

  it("rejects impossible dates and reversed periods", () => {
    expect(validateSalesReportPeriod("2026-02-30", "2026-03-01").ok).toBe(false);
    expect(validateSalesReportPeriod("2026-03-01", "2026-02-01").ok).toBe(false);
  });

  it("rejects periods longer than 366 days", () => {
    expect(validateSalesReportPeriod("2025-01-01", "2026-01-03")).toEqual({
      ok: false,
      reason: "A sales report can cover at most 366 days.",
    });
  });
});
