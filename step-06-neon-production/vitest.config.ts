import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// The suite tests SQL construction only; this dummy local URL satisfies the
// Hyperdrive emulator without connecting to Neon or a real Postgres instance.
process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE ??=
  "postgres://test:test@127.0.0.1:5432/test";

export default defineConfig({
  plugins:[cloudflareTest({wrangler:{configPath:"./wrangler.jsonc"}})],
  test:{include:["test/**/*.test.ts"],clearMocks:true,restoreMocks:true}
});
