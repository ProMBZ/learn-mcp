import { describe, expect, it } from "vitest";
import {
  reportPeriodDays,
  requiresLongReportConfirmation,
  validateSalesReportPeriod,
} from "../src/sales-report-aggregate";

describe("long sales report periods", () => {
  it("accepts periods up to five calendar years", () => {
    expect(validateSalesReportPeriod("2022-01-01", "2027-01-01").ok).toBe(true);
    expect(validateSalesReportPeriod("2022-06-15", "2027-06-15").ok).toBe(true);
  });
  it("requires confirmation for periods longer than one year", () => {
    expect(requiresLongReportConfirmation("2026-01-01", "2027-01-01")).toBe(false);
    expect(requiresLongReportConfirmation("2025-01-01", "2027-01-01")).toBe(true);
    expect(reportPeriodDays("2025-01-01", "2027-01-01")).toBe(730);
  });
  it("rejects impossible dates and periods longer than five calendar years", () => {
    expect(validateSalesReportPeriod("2020-01-01", "2026-01-01").ok).toBe(false);
    expect(validateSalesReportPeriod("2026-02-30", "2026-03-01").ok).toBe(false);
  });
});
