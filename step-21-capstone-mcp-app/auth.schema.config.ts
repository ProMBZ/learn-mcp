import { betterAuth } from "better-auth";
import { createAuthPlugins, type MetadataFetcher } from "./src/auth-plugins";

// The schema generator loads plugin definitions but never fetches CIMD metadata.
// The deployed Worker supplies the real SSRF-hardened Cloudflare socket transport.
const schemaOnlyMetadataFetcher: MetadataFetcher = async () =>
  new Response("Schema-generation transport: network access is disabled.", { status: 503 });

export const auth = betterAuth({
  appName: "GearStock Inventory",
  baseURL: "https://schema.gearstock.invalid",
  basePath: "/api/auth",
  secret: "schema-generation-only-secret-not-used-at-runtime",
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false,
    minPasswordLength: 12,
  },
  advanced: {
    ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
  },
  disabledPaths: ["/token"],
  plugins: createAuthPlugins(
    "https://schema.gearstock.invalid/mcp",
    schemaOnlyMetadataFetcher,
  ).plugins,
});
