import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./auth-schema.generated.ts",
  out: "./migrations",
  dialect: "sqlite",
  strict: true,
  verbose: true,
});
