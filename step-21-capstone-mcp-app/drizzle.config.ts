import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./db/auth-schema.ts",
  out: "./db/auth-drizzle-migrations",
  dialect: "sqlite",
  strict: true,
  verbose: true,
});
