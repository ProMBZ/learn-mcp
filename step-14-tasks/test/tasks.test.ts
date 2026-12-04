import { describe, expect, it } from "vitest";
import {
  canAccessReportRun,
  canCancelReportStatus,
  mapReportStatusToTaskStatus,
  shouldCancelForMissingStarter,
} from "../src/report-task-store";

const row = { org_id: "company-a", started_by: "user-a" };

describe("MCP Tasks access and lifecycle", () => {
  it("rejects another company's task ID", () => {
    expect(canAccessReportRun(row, "company-a", "user-a")).toBe(true);
    expect(canAccessReportRun(row, "company-b", "user-a")).toBe(false);
  });
  it("rejects another user's task ID in the same company", () => {
    expect(canAccessReportRun(row, "company-a", "user-b")).toBe(false);
  });
  it("maps report states to Tasks states", () => {
    expect(mapReportStatusToTaskStatus("queued")).toBe("working");
    expect(mapReportStatusToTaskStatus("awaiting_approval")).toBe("working");
    expect(mapReportStatusToTaskStatus("awaiting_confirmation")).toBe("input_required");
    expect(mapReportStatusToTaskStatus("published")).toBe("completed");
    expect(mapReportStatusToTaskStatus("refused")).toBe("completed");
    expect(mapReportStatusToTaskStatus("expired")).toBe("completed");
    expect(mapReportStatusToTaskStatus("cancelled")).toBe("cancelled");
    expect(mapReportStatusToTaskStatus("failed")).toBe("failed");
  });
  it("only allows cancellation while a task is non-terminal", () => {
    expect(canCancelReportStatus("queued")).toBe(true);
    expect(canCancelReportStatus("awaiting_confirmation")).toBe(true);
    expect(canCancelReportStatus("awaiting_approval")).toBe(true);
    expect(canCancelReportStatus("published")).toBe(false);
    expect(canCancelReportStatus("cancelled")).toBe(false);
  });
  it("cancels when the original starter is removed while waiting", () => {
    expect(shouldCancelForMissingStarter(false)).toBe(true);
    expect(shouldCancelForMissingStarter(true)).toBe(false);
  });
});
