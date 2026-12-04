import { config } from "dotenv";
import { Client } from "pg";

config({ path: ".dev.vars" });

const targetOrgId = process.argv[2];
if (!targetOrgId || targetOrgId === "demo-org") {
  throw new Error("Usage: npm run db:seed -- <your-company-org-id>; do not seed demo-org into itself.");
}
if (!/^[a-zA-Z0-9_-]{3,128}$/.test(targetOrgId)) {
  throw new Error("Company ID contains unsupported characters.");
}
const connectionString = process.env.NEON_ADMIN_DATABASE_URL;
if (!connectionString) throw new Error("Set NEON_ADMIN_DATABASE_URL in .dev.vars.");

const client = new Client({ connectionString, application_name: "gearstock-step-05-demo-seed" });
client.on("error", (error) => console.error("Seed client error:", error.message));

async function main(): Promise<void> {
  await client.connect();
  await client.query("BEGIN");
  try {
    await client.query(
      "INSERT INTO customers SELECT $1, customer_id, customer_name, email, city FROM customers WHERE org_id = 'demo-org' ON CONFLICT DO NOTHING",
      [targetOrgId],
    );
    await client.query(
      "INSERT INTO categories SELECT $1, category_id, category_name FROM categories WHERE org_id = 'demo-org' ON CONFLICT DO NOTHING",
      [targetOrgId],
    );
    await client.query(
      "INSERT INTO products SELECT $1, product_id, product_name, category_id, catalog_price FROM products WHERE org_id = 'demo-org' ON CONFLICT DO NOTHING",
      [targetOrgId],
    );
    await client.query(
      "INSERT INTO orders SELECT $1, order_id, customer_id, order_date, status, created_at FROM orders WHERE org_id = 'demo-org' ON CONFLICT DO NOTHING",
      [targetOrgId],
    );
    await client.query(
      "INSERT INTO order_items SELECT $1, order_id, line_no, product_id, quantity, unit_price FROM order_items WHERE org_id = 'demo-org' ON CONFLICT DO NOTHING",
      [targetOrgId],
    );
    await client.query("COMMIT");
    console.log("Copied the demo sales dataset into company:", targetOrgId);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.stack : error);
  process.exitCode = 1;
});