import type { ImportCsvRow } from "./types";

export const ORDER_IMPORT_CSV_HEADERS = [
  "order_id",
  "order_date",
  "status",
  "customer_id",
  "product_id",
  "quantity",
  "unit_price",
] as const;

export const MAX_IMPORT_CSV_BYTES = 200_000;
export const MAX_IMPORT_ROWS = 5_000;

export interface ValidOrderImportRow {
  orderId: string;
  orderDate: string;
  status: "open" | "completed" | "cancelled";
  customerId: string;
  productId: string;
  quantity: number;
  unitPrice: number;
}

function splitCsvRecords(input: string): string[][] {
  const records: string[][] = [];
  let record: string[] = [];
  let field = "";
  let inQuotes = false;
  let closedQuote = false;

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];

    if (inQuotes) {
      if (char === '"') {
        if (input[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
          closedQuote = true;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      if (field.length !== 0 || closedQuote) {
        throw new Error("CSV contains a quote in an unquoted field.");
      }
      inQuotes = true;
      continue;
    }

    if (char === ",") {
      record.push(field);
      field = "";
      closedQuote = false;
      continue;
    }

    if (char === "\n" || char === "\r") {
      if (char === "\r" && input[index + 1] === "\n") index += 1;
      record.push(field);
      records.push(record);
      record = [];
      field = "";
      closedQuote = false;
      continue;
    }

    if (closedQuote && char !== " " && char !== "\t") {
      throw new Error("CSV has characters after a closing quote.");
    }
    if (!closedQuote) field += char;
  }

  if (inQuotes) throw new Error("CSV contains an unterminated quoted field.");
  if (field.length > 0 || record.length > 0 || closedQuote) {
    record.push(field);
    records.push(record);
  }

  return records;
}

export function parseOrdersCsv(input: string): ImportCsvRow[] {
  const byteLength = new TextEncoder().encode(input).byteLength;
  if (byteLength === 0) throw new Error("CSV is empty.");
  if (byteLength > MAX_IMPORT_CSV_BYTES) {
    throw new Error("CSV exceeds the 200 KB import limit.");
  }

  const records = splitCsvRecords(input).filter(
    (record) => record.some((value) => value.trim().length > 0),
  );
  if (records.length < 2) throw new Error("CSV must contain a header and at least one data row.");

  const header = records[0].map((value) => value.trim().toLowerCase());
  if (
    header.length !== ORDER_IMPORT_CSV_HEADERS.length ||
    ORDER_IMPORT_CSV_HEADERS.some((expected, index) => header[index] !== expected)
  ) {
    throw new Error(
      "CSV header must be exactly: " + ORDER_IMPORT_CSV_HEADERS.join(", ") + ".",
    );
  }

  const rows = records.slice(1).map((values, index) => ({
    rowNumber: index + 2,
    values,
  }));

  if (rows.length > MAX_IMPORT_ROWS) {
    throw new Error("CSV exceeds the 5,000-row import limit.");
  }
  if (rows.some((row) => row.values.length > 20)) {
    throw new Error("A CSV row may contain no more than 20 columns.");
  }
  if (rows.some((row) => row.values.some((value) => value.length > 500))) {
    throw new Error("CSV fields must be 500 characters or fewer.");
  }
  return rows;
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function validateOrderImportRow(
  row: ImportCsvRow,
): { ok: true; value: ValidOrderImportRow } | { ok: false; reason: string } {
  if (row.values.length !== ORDER_IMPORT_CSV_HEADERS.length) {
    return { ok: false, reason: "Expected exactly seven columns." };
  }

  const [orderId, orderDate, status, customerId, productId, quantityText, unitPriceText] =
    row.values.map((value) => value.trim());

  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(orderId)) {
    return { ok: false, reason: "order_id must be 1–80 safe identifier characters." };
  }
  if (!validDate(orderDate)) return { ok: false, reason: "order_date must be a real YYYY-MM-DD date." };
  if (status !== "open" && status !== "completed" && status !== "cancelled") {
    return { ok: false, reason: "status must be open, completed or cancelled." };
  }
  if (!customerId || customerId.length > 80) {
    return { ok: false, reason: "customer_id must contain 1–80 characters." };
  }
  if (!productId || productId.length > 80) {
    return { ok: false, reason: "product_id must contain 1–80 characters." };
  }
  if (!/^\d{1,3}$/.test(quantityText)) {
    return { ok: false, reason: "quantity must be a whole number from 1 to 999." };
  }
  const quantity = Number(quantityText);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999) {
    return { ok: false, reason: "quantity must be a whole number from 1 to 999." };
  }
  if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(unitPriceText)) {
    return { ok: false, reason: "unit_price must be a non-negative amount with at most two decimals." };
  }
  const unitPrice = Number(unitPriceText);
  if (!Number.isFinite(unitPrice) || unitPrice > 1_000_000_000) {
    return { ok: false, reason: "unit_price is outside the supported range." };
  }

  return {
    ok: true,
    value: { orderId, orderDate, status, customerId, productId, quantity, unitPrice },
  };
}
