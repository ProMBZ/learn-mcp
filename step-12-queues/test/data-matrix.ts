import { Client } from "pg";

type DatabaseTarget = {
  name: "shared" | "enterprise";
  url: string;
};

function requiredTarget(name: DatabaseTarget["name"]): DatabaseTarget {
  const variable = name === "shared" ? "NEON_TEST_SHARED_URL" : "NEON_TEST_ENTERPRISE_URL";
  const url = process.env[variable];
  if (!url || url.includes("REPLACE_WITH") || url === "postgresql://...") {
    throw new Error(
      `Set ${variable} to a disposable Neon branch using the non-owner gearstock_app role. ` +
        "This test never writes to a normal application branch and rolls back all fixtures.",
    );
  }
  if (!url.includes("neon.tech")) {
    throw new Error(`${variable} must point to a Neon branch, not an unverified database.`);
  }
  return { name, url };
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function checkTarget(target: DatabaseTarget): Promise<void> {
  console.log(`Checking ${target.name} tenant matrix...`);
  const client = new Client({
    connectionString: target.url,
    application_name: `gearstock-step-07-${target.name}-tenant-matrix`,
  });
  const tenantA = `matrix-a-${crypto.randomUUID()}`;
  const tenantB = `matrix-b-${crypto.randomUUID()}`;
  const categoryA = `category-a-${crypto.randomUUID()}`;
  const categoryB = `category-b-${crypto.randomUUID()}`;
  const productA = `product-a-${crypto.randomUUID()}`;
  const productB = `product-b-${crypto.randomUUID()}`;

  await client.connect();
  try {
    const role = await client.query(
      "SELECT current_user, rolsuper, rolbypassrls, rolcreatedb, rolcreaterole, rolreplication FROM pg_roles WHERE rolname = current_user",
    );
    const flags = role.rows[0];
    assert(flags?.current_user === "gearstock_app", `${target.name}: must use gearstock_app, not an owner role`);
    assert(
      !flags.rolsuper && !flags.rolbypassrls && !flags.rolcreatedb && !flags.rolcreaterole && !flags.rolreplication,
      `${target.name}: runtime role has excessive PostgreSQL privileges`,
    );

    await client.query("BEGIN");
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantA]);
    await client.query("INSERT INTO categories(org_id, category_id, category_name) VALUES ($1, $2, $3)", [tenantA, categoryA, "Matrix A"]);
    await client.query(
      "INSERT INTO customers(org_id, customer_id, customer_name, email, city) VALUES ($1, $2, $3, $4, $5)",
      [tenantA, `customer-a-${crypto.randomUUID()}`, "Matrix Tenant A", `${tenantA}@example.test`, "A City"],
    );
    await client.query(
      "INSERT INTO products(org_id, product_id, product_name, category_id, catalog_price) VALUES ($1, $2, $3, $4, $5)",
      [tenantA, productA, "Matrix Product A", categoryA, 10],
    );

    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantB]);
    await client.query("INSERT INTO categories(org_id, category_id, category_name) VALUES ($1, $2, $3)", [tenantB, categoryB, "Matrix B"]);
    await client.query(
      "INSERT INTO customers(org_id, customer_id, customer_name, email, city) VALUES ($1, $2, $3, $4, $5)",
      [tenantB, `customer-b-${crypto.randomUUID()}`, "Matrix Tenant B", `${tenantB}@example.test`, "B City"],
    );
    await client.query(
      "INSERT INTO products(org_id, product_id, product_name, category_id, catalog_price) VALUES ($1, $2, $3, $4, $5)",
      [tenantB, productB, "Matrix Product B", categoryB, 20],
    );

    const hidden = await client.query("SELECT product_id FROM products WHERE product_id = $1", [productA]);
    const visible = await client.query("SELECT product_id FROM products WHERE product_id = $1", [productB]);
    assert(hidden.rowCount === 0 && visible.rowCount === 1, `${target.name}: tenant B read isolation failed`);

    const update = await client.query("UPDATE products SET catalog_price = 999 WHERE product_id = $1", [productA]);
    const remove = await client.query("DELETE FROM products WHERE product_id = $1", [productA]);
    assert(update.rowCount === 0 && remove.rowCount === 0, `${target.name}: tenant B changed tenant A data`);

    let insertRejected = false;
    await client.query("SAVEPOINT cross_tenant_insert");
    try {
      await client.query(
        "INSERT INTO products(org_id, product_id, product_name, category_id, catalog_price) VALUES ($1, $2, $3, $4, $5)",
        [tenantA, `forbidden-${crypto.randomUUID()}`, "Forbidden", categoryA, 1],
      );
    } catch (error) {
      await client.query("ROLLBACK TO SAVEPOINT cross_tenant_insert");
      insertRejected = (error as { code?: string }).code === "42501";
    }
    assert(insertRejected, `${target.name}: cross-tenant insert was not rejected by RLS`);

    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantA]);
    const own = await client.query("SELECT product_id FROM products WHERE product_id = $1", [productA]);
    const foreign = await client.query("SELECT product_id FROM products WHERE product_id = $1", [productB]);
    assert(own.rowCount === 1 && foreign.rowCount === 0, `${target.name}: tenant A visibility check failed`);

    await client.query("ROLLBACK");
    console.log(`PASS ${target.name}: role least privilege, read isolation, update/delete blocking and RLS insert blocking`);
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

async function main(): Promise<void> {
  await checkTarget(requiredTarget("shared"));
  await checkTarget(requiredTarget("enterprise"));
  console.log("PASS: shared and dedicated Neon tenant matrix completed with rolled-back fixtures.");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});


