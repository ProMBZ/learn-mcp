import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// Unit tests use pure helpers; the placeholder is never used to query a database.
for (const binding of ["HYPERDRIVE_SHARED", "HYPERDRIVE_ENTERPRISE"]) {
  process.env[`CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_${binding}`] ??=
    "postgres://test:test@127.0.0.1:5432/test";
}

export default defineConfig({
  plugins:[cloudflareTest({
    wrangler:{configPath:"./wrangler.jsonc"},
    remoteBindings:false,
  })],
  test:{include:["test/**/*.test.ts"],clearMocks:true,restoreMocks:true}
});
