import {cloudflareTest} from "@cloudflare/vitest-plugin";
import {defineConfig} from "vitest/config";
export default defineConfig({
 plugins:[cloudflareTest({
  wrangler:{configPath:"./wrangler.jsonc"},
  remoteBindings:false,
  miniflare:{bindings:{
   BETTER_AUTH_SECRET:"step21-local-test-better-auth-secret-with-at-least-32-characters",
   REQUEST_STATE_HMAC_SECRET:"step21-local-test-hmac-secret-with-at-least-32-bytes"
  }}
 })],
 test:{include:["test/**/*.test.ts"],clearMocks:true,restoreMocks:true,fileParallelism:false,maxWorkers:1,testTimeout:20000,hookTimeout:20000}
});
