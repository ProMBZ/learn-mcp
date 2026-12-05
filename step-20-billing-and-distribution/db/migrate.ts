import { config } from "dotenv";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { Client } from "pg";

config({ path: ".migration.env" });

async function main(): Promise<void> {
  const targetEnvironment = (process.argv[2] ?? process.env.GEARSTOCK_ENV ?? "dev").toLowerCase();
  if (!["dev", "staging", "production"].includes(targetEnvironment)) {
    throw new Error("Environment must be dev, staging or production.");
  }
  const variableName = "NEON_ADMIN_DATABASE_URL_" + targetEnvironment.toUpperCase();
  const connectionString = process.env[variableName];
  if (!connectionString) {
    throw new Error("Set " + variableName + " in .migration.env. Migrations are never run against an implicit shared URL.");
  }
  const client = new Client({
    connectionString,
    application_name: "gearstock-step-18-" + targetEnvironment + "-migrator"
  });
  client.on("error", (error) => console.error("Migration client error:", error.message));
  await client.connect();

  try {
    await client.query("CREATE TABLE IF NOT EXISTS public.schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())");
    const directory = join(process.cwd(), "db", "migrations");
    const files = (await readdir(directory)).filter((name) => name.endsWith(".sql")).sort();
    for (const name of files) {
      const exists = await client.query("SELECT 1 FROM public.schema_migrations WHERE name = $1", [name]);
      if (exists.rowCount) {
        console.log("Already applied:", name);
        continue;
      }
      const sql = await readFile(join(directory, name), "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("INSERT INTO public.schema_migrations (name) VALUES ($1)", [name]);
        await client.query("COMMIT");
        console.log("Applied:", name, "to", targetEnvironment);
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    }
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.stack : error);
  process.exitCode = 1;
});
