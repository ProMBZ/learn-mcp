import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// These tests exercise tenant helpers and do not connect to Postgres. The local
// placeholder only lets Miniflare construct Hyperdrive during the test run.
for (const binding of ["HYPERDRIVE_SHARED", "HYPERDRIVE_ENTERPRISE"]) {
  process.env[`CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_${binding}`] ??=
    "postgres://test:test@127.0.0.1:5432/test";
}

export default defineConfig({
  plugins:[cloudflareTest({wrangler:{configPath:"./wrangler.jsonc"},remoteBindings:false})],
  test:{include:["test/**/*.test.ts"],clearMocks:true,restoreMocks:true}
});
