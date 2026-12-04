import { describe, expect, it } from "vitest";
import {
  ORDER_IMPORT_CSV_HEADERS,
  parseOrdersCsv,
  validateOrderImportRow,
} from "../src/order-import-csv";

const validCsv = [
  ORDER_IMPORT_CSV_HEADERS.join(","),
  "ord-001,2026-11-15,completed,cust-001,prod-001,2,19.95",
].join("\n");

describe("order import CSV", () => {
  it("parses quoted CSV fields and preserves row numbers", () => {
    const rows = parseOrdersCsv(
      [
        ORDER_IMPORT_CSV_HEADERS.join(","),
        '"ord,002",2026-11-16,open,cust-001,prod-001,1,9.50',
      ].join("\n"),
    );
    expect(rows).toEqual([
      {
        rowNumber: 2,
        values: ["ord,002", "2026-11-16", "open", "cust-001", "prod-001", "1", "9.50"],
      },
    ]);
  });

  it("requires the exact, ordered header", () => {
    expect(() => parseOrdersCsv("order_id,customer_id\nord-1,cust-1")).toThrow(
      "CSV header must be exactly",
    );
  });

  it("rejects malformed quoted fields", () => {
    expect(() =>
      parseOrdersCsv(
        ORDER_IMPORT_CSV_HEADERS.join(",") +
          '\n"ord-1,2026-11-15,open,cust-1,prod-1,1,10.00',
      ),
    ).toThrow("unterminated");
  });

  it("reports a short row as a row-level validation failure", () => {
    const [row] = parseOrdersCsv(
      [ORDER_IMPORT_CSV_HEADERS.join(","), "ord-001,2026-11-15"].join("\\n"),
    );
    expect(validateOrderImportRow(row)).toEqual({
      ok: false,
      reason: "Expected exactly seven columns.",
    });
  });

  it("rejects rows with too many columns before queueing", () => {
    const tooMany = Array.from({ length: 21 }, () => "x").join(",");
    expect(() =>
      parseOrdersCsv([ORDER_IMPORT_CSV_HEADERS.join(","), tooMany].join("\\n")),
    ).toThrow("no more than 20 columns");
  });

  it("rejects a row with invalid quantity", () => {
    const [row] = parseOrdersCsv(
      [
        ORDER_IMPORT_CSV_HEADERS.join(","),
        "ord-001,2026-11-15,completed,cust-001,prod-001,0,19.95",
      ].join("\n"),
    );
    expect(validateOrderImportRow(row)).toEqual({
      ok: false,
      reason: "quantity must be a whole number from 1 to 999.",
    });
  });

  it("accepts a valid order row", () => {
    const [row] = parseOrdersCsv(validCsv);
    expect(validateOrderImportRow(row)).toMatchObject({
      ok: true,
      value: {
        orderId: "ord-001",
        quantity: 2,
        unitPrice: 19.95,
      },
    });
  });
});
