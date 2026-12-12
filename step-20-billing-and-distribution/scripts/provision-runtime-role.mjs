import { Client } from "pg";

const adminUrl = process.env.ADMIN_URL;
const password = process.env.APP_PASSWORD;
if (!adminUrl || !password) throw new Error("ADMIN_URL and APP_PASSWORD are required.");
if (!/^[A-Za-z0-9]{64}$/.test(password)) throw new Error("APP_PASSWORD must be a 64-character alphanumeric value.");

const client = new Client({ connectionString: adminUrl, application_name: "gearstock-runtime-role-provisioner" });
await client.connect();
try {
  const role = "gearstock_app";
  const exists = await client.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [role]);
  if (!exists.rowCount) throw new Error("gearstock_app is missing; create it with the Neon scoped-role command first.");
  const template = "ALTER ROLE %I PASSWORD %L";
  const statement = await client.query("SELECT format($1::text, $2::text, $3::text) AS sql", [template, role, password]);
  await client.query(statement.rows[0].sql);
  await client.query("GRANT CONNECT ON DATABASE neondb TO \"gearstock_app\"");
  await client.query("GRANT USAGE ON SCHEMA public TO \"gearstock_app\"");

  const tables = await client.query(
    "SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace " +
      "WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND c.relrowsecurity",
  );
  for (const row of tables.rows) {
    const grant = await client.query(
      "SELECT format('GRANT SELECT,INSERT,UPDATE,DELETE ON TABLE public.%I TO %I', $1, $2) AS sql",
      [row.relname, role],
    );
    await client.query(grant.rows[0].sql);
  }
  console.log(`PASS: ${role} provisioned with ${tables.rowCount} current RLS-protected table grants.`);
} finally {
  await client.end();
}
