import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// These tests exercise billing helpers and Durable Objects without querying Neon.
for (const binding of ["HYPERDRIVE_SHARED", "HYPERDRIVE_ENTERPRISE"]) {
  process.env[`CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_${binding}`] ??=
    "postgres://test:test@127.0.0.1:5432/test";
}

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.jsonc" },
      // Keep CI fully local: remote-only bindings are mocked in test code,
      // never proxied through a developer's or CI's Cloudflare account.
      remoteBindings: false,
      miniflare: {
        bindings: {
          REQUEST_STATE_HMAC_SECRET: "step17-test-only-hmac-secret-with-at-least-32-bytes",
        },
      },
    }),
  ],
  test: {
    include: ["test/**/*.test.ts"],
    clearMocks: true,
    restoreMocks: true,
    fileParallelism: false,
    maxWorkers: 1,
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
});
