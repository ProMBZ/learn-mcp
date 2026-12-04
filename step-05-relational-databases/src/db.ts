import { env } from "cloudflare:workers";
import { Client } from "pg";
import type { Env as GearStockEnv } from "./types";

export async function withDatabase<T>(operation: (client: Client) => Promise<T>): Promise<T> {
  const runtimeEnv = env as unknown as GearStockEnv;
  const client = new Client({
    connectionString: runtimeEnv.NEON_DATABASE_URL,
    application_name: "gearstock-step-05",
  });
  client.on("error", (error) => {
    console.error("Postgres client emitted an error:", error.message);
  });

  await client.connect();
  try {
    return await operation(client);
  } finally {
    await client.end().catch((error: unknown) => {
      console.error("Postgres client close failed:", error instanceof Error ? error.message : "unknown error");
    });
  }
}

export async function withTransaction<T>(
  client: Client,
  operation: () => Promise<T>,
): Promise<T> {
  await client.query("BEGIN");
  try {
    const result = await operation();
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch((rollbackError: unknown) => {
      console.error("Postgres rollback failed:", rollbackError instanceof Error ? rollbackError.message : "unknown error");
    });
    throw error;
  }
}