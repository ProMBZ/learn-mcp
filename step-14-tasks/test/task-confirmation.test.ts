import { describe, expect, it } from "vitest";
import {
  canAccessReportRun,
  mapReportStatusToTaskStatus,
  shouldCancelForMissingStarter,
} from "../src/report-task-store";
import { requiresLongReportConfirmation } from "../src/sales-report-aggregate";

describe("long-period confirmation security", () => {
  it("binds a response to the original user and company", () => {
    const task = { org_id: "org-1", started_by: "user-1" };
    expect(canAccessReportRun(task, "org-1", "user-1")).toBe(true);
    expect(canAccessReportRun(task, "org-1", "user-2")).toBe(false);
    expect(canAccessReportRun(task, "org-2", "user-1")).toBe(false);
  });
  it("holds reports longer than one year at input_required", () => {
    expect(requiresLongReportConfirmation("2024-01-01", "2026-01-01")).toBe(true);
    expect(mapReportStatusToTaskStatus("awaiting_confirmation")).toBe("input_required");
  });
  it("cancels when the starter is removed during the wait", () => {
    expect(shouldCancelForMissingStarter(false)).toBe(true);
    expect(mapReportStatusToTaskStatus("cancelled")).toBe("cancelled");
  });
});
