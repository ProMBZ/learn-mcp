import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.jsonc" },
      // Keep security tests local and deterministic; never use a developer's Cloudflare account.
      remoteBindings: false,
      miniflare: {
        bindings: {
          REQUEST_STATE_HMAC_SECRET: "step16-test-only-hmac-secret-with-at-least-32-bytes",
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
