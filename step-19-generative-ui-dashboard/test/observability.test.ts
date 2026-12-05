import { describe, expect, it } from "vitest";
import { withSpan } from "../src/observability";

describe("Cloudflare-native observability spans", () => {
  it("returns the operation result from a nested span", async () => {
    const result = await withSpan(
      "test.operation",
      {
        "gearstock.company_id": "test-company",
        "mcp.tool.name": "list_orders",
        authorization: "must-not-be-recorded",
      },
      async () => 42,
    );
    expect(result).toBe(42);
  });

  it("propagates failures so Worker error handling still works", async () => {
    await expect(
      withSpan("test.failure", { "mcp.tool.name": "test_tool" }, async () => {
        throw new TypeError("synthetic test failure");
      }),
    ).rejects.toThrow("synthetic test failure");
  });
});
