import { McpServer } from "@modelcontextprotocol/server";
import { getMcpAuthContext } from "agents/mcp/server";
import { z } from "zod";
import { withDatabase } from "./db";
import { BUSINESS_QUESTIONS, businessQuestionSql } from "./queries";
import type { AuthenticatedUser } from "./types";

function identity(): AuthenticatedUser {
  const props = getMcpAuthContext()?.props as AuthenticatedUser | undefined;
  if (!props?.userId || !props.orgId) throw new Error("Missing verified GearStock identity.");
  return props;
}

export function createServer(): McpServer {
  const server = new McpServer({ name: "gearstock-sales-schema", version: "1.0.0" });

  server.registerTool("who_am_i", {
    title: "Show authenticated company",
    description: "Return the verified user, company and role from the OAuth token. Use this before database seeding or tenant-scoped checks; never ask the person to supply an ID.",
    inputSchema: z.object({}),
    outputSchema: z.object({ userId: z.string(), orgId: z.string(), role: z.enum(["owner", "admin", "member"]) }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async () => {
    const user = identity();
    return {
      content: [{ type: "text", text: `Authenticated as ${user.userId} in company ${user.orgId} with role ${user.role}.` }],
      structuredContent: user,
    };
  });

  server.registerTool("describe_schema", {
    title: "Describe the sales database",
    description: "Explain GearStock's normalized 3NF sales schema, its primary keys, composite foreign keys and why order_items keeps the sale-time unit_price. Use before answering structural questions about the data.",
    inputSchema: z.object({}),
    outputSchema: z.object({
      tables: z.array(z.object({
        name: z.string(),
        purpose: z.string(),
        primaryKey: z.string(),
        foreignKeys: z.array(z.string()),
      })),
    }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async () => {
    const tables = [
      { name: "customers", purpose: "One row per customer and company.", primaryKey: "(org_id, customer_id)", foreignKeys: [] },
      { name: "categories", purpose: "The product category catalogue.", primaryKey: "(org_id, category_id)", foreignKeys: [] },
      { name: "products", purpose: "One row per product; catalog_price is the current catalogue price.", primaryKey: "(org_id, product_id)", foreignKeys: ["(org_id, category_id) -> categories"] },
      { name: "orders", purpose: "One purchase order header and customer per company.", primaryKey: "(org_id, order_id)", foreignKeys: ["(org_id, customer_id) -> customers"] },
      { name: "order_items", purpose: "One product line on an order; unit_price snapshots the agreed sale price.", primaryKey: "(org_id, order_id, line_no)", foreignKeys: ["(org_id, order_id) -> orders", "(org_id, product_id) -> products"] },
    ];
    return { content: [{ type: "text", text: "The normalized design has five business tables, all keyed by org_id so a relationship cannot cross companies." }], structuredContent: { tables } };
  });

  server.registerTool("answer_business_question", {
    title: "Answer a sales question",
    description: "Answer a business question using one of the ten named, reviewed SQL queries. Choose the closest question type; never invent or submit SQL. Results are scoped to the signed-in company and date window.",
    inputSchema: z.object({
      question: z.enum(BUSINESS_QUESTIONS),
      startDate: z.string().date().optional(),
      endDate: z.string().date().optional(),
      limit: z.number().int().min(1).max(50).optional(),
    }),
    outputSchema: z.object({
      question: z.enum(BUSINESS_QUESTIONS),
      rows: z.array(z.record(z.string(), z.unknown())),
    }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ question, startDate, endDate, limit }) => {
    const user = identity();
    const from = startDate ?? "2000-01-01";
    const to = endDate ?? "2100-01-01";
    if (from >= to) {
      return { isError: true, content: [{ type: "text", text: "startDate must be earlier than endDate." }], structuredContent: { question, rows: [] } };
    }
    try {
      const rows = await withDatabase(async (client) => {
        const result = await client.query(businessQuestionSql(question), [user.orgId, from, to, limit ?? 20]);
        return result.rows as Array<Record<string, unknown>>;
      });
      return { content: [{ type: "text", text: "Answered " + question + " with " + rows.length + " row(s)." }], structuredContent: { question, rows } };
    } catch (error) {
      return { isError: true, content: [{ type: "text", text: "The sales query failed: " + (error instanceof Error ? error.message : "unknown database error") }], structuredContent: { question, rows: [] } };
    }
  });

  server.registerTool("compare_designs", {
    title: "Compare flat and normalized data",
    description: "Compare the original flat spreadsheet with the normalized sales tables. Use to explain repeated customer facts, multi-valued cells, update anomalies and the value of normal forms.",
    inputSchema: z.object({}),
    outputSchema: z.object({
      flatRows: z.number(),
      normalizedOrders: z.number(),
      customersWithConflictingCities: z.array(z.object({ customerId: z.string(), cities: z.array(z.string()) })),
      multiValueCells: z.array(z.object({ sourceRow: z.number(), productsCell: z.string() })),
    }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async () => {
    const user = identity();
    try {
      const result = await withDatabase(async (client) => {
        const flat = await client.query(
          "SELECT count(*)::int AS count FROM staging.flat_sales WHERE org_id = $1",
          [user.orgId],
        );
        const orders = await client.query(
          "SELECT count(*)::int AS count FROM orders WHERE org_id = $1",
          [user.orgId],
        );
        const cities = await client.query(
          "SELECT customer_id, array_agg(DISTINCT customer_city ORDER BY customer_city) AS cities FROM staging.flat_sales WHERE org_id = $1 GROUP BY customer_id HAVING count(DISTINCT customer_city) > 1",
          [user.orgId],
        );
        const cells = await client.query(
          "SELECT source_row, product_names_cell FROM staging.flat_sales WHERE org_id = $1 AND position(';' in product_names_cell) > 0 ORDER BY source_row LIMIT 20",
          [user.orgId],
        );
        return {
          flatRows: Number(flat.rows[0]?.count ?? 0),
          normalizedOrders: Number(orders.rows[0]?.count ?? 0),
          customersWithConflictingCities: cities.rows.map((row) => ({
            customerId: String(row.customer_id),
            cities: (row.cities as string[]) ?? [],
          })),
          multiValueCells: cells.rows.map((row) => ({
            sourceRow: Number(row.source_row),
            productsCell: String(row.product_names_cell),
          })),
        };
      });
      return { content: [{ type: "text", text: "Compared the staging spreadsheet against normalized sales data. Conflicts and multi-value cells are listed as anomalies, not silently repaired." }], structuredContent: result };
    } catch (error) {
      return {
        isError: true,
        content: [{ type: "text", text: "Could not compare the two designs: " + (error instanceof Error ? error.message : "unknown database error") }],
        structuredContent: { flatRows: 0, normalizedOrders: 0, customersWithConflictingCities: [], multiValueCells: [] },
      };
    }
  });

  return server;
}
