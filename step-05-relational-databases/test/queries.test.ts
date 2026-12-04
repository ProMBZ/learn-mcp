import { describe, expect, it } from "vitest";
import { BUSINESS_QUESTIONS, businessQuestionSql } from "../src/queries";

describe("fixed GearStock business queries", () => {
  it("offers exactly ten named questions", () => {
    expect(BUSINESS_QUESTIONS).toHaveLength(10);
  });

  it("keeps all queries parameterized and explicitly company scoped", () => {
    for (const question of BUSINESS_QUESTIONS) {
      const sql = businessQuestionSql(question).toLowerCase();
      expect(sql).toContain("$1");
      expect(sql).toContain("org_id = $1");
      expect(sql).not.toMatch(/\b(exec|execute|drop|alter)\b/i);
    }
  });

  it("does not accept arbitrary model-supplied SQL", () => {
    expect(() => businessQuestionSql("select * from users" as never)).toThrow();
  });
});