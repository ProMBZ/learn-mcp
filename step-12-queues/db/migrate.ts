import "dotenv/config";
import { config } from "dotenv";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { Client } from "pg";

config({ path: ".dev.vars" });

async function main(): Promise<void> {
  const connectionString = process.env.NEON_ADMIN_DATABASE_URL;
  if (!connectionString) throw new Error("Set NEON_ADMIN_DATABASE_URL in .dev.vars before running migrations.");
  const client = new Client({ connectionString, application_name: "gearstock-step-12-migrator" });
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
        console.log("Applied:", name);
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