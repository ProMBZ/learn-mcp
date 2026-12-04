import { describe, expect, it } from "vitest";
import {
  maxReportEndDate,
  reportPeriodDays,
  requiresLongReportConfirmation,
  validateSalesReportPeriod,
} from "../src/sales-report-aggregate";

describe("long sales report periods", () => {
  it("accepts periods up to five calendar years", () => {
    expect(validateSalesReportPeriod("2022-01-01", "2027-01-01").ok).toBe(true);
    expect(validateSalesReportPeriod("2022-06-15", "2027-06-15").ok).toBe(true);
  });

  it("requires confirmation after the first calendar anniversary", () => {
    expect(requiresLongReportConfirmation("2026-01-01", "2027-01-01")).toBe(false);
    expect(requiresLongReportConfirmation("2023-01-01", "2024-01-01")).toBe(false);
    expect(requiresLongReportConfirmation("2023-01-01", "2024-01-02")).toBe(true);
    expect(requiresLongReportConfirmation("2024-01-01", "2025-01-02")).toBe(true);
    expect(reportPeriodDays("2023-01-01", "2024-01-02")).toBe(366);
  });

  it("clamps a leap-day anniversary in a non-leap year", () => {
    expect(maxReportEndDate("2024-02-29", 1)).toBe("2025-02-28");
    expect(requiresLongReportConfirmation("2024-02-29", "2025-02-28")).toBe(false);
    expect(requiresLongReportConfirmation("2024-02-29", "2025-03-01")).toBe(true);
  });

  it("rejects impossible dates and periods longer than five calendar years", () => {
    expect(validateSalesReportPeriod("2020-01-01", "2026-01-01").ok).toBe(false);
    expect(validateSalesReportPeriod("2026-02-30", "2026-03-01").ok).toBe(false);
  });
});
