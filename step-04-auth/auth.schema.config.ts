import { betterAuth } from "better-auth";
import { mcp } from "@better-auth/mcp";
import { cimd } from "@better-auth/cimd";
import { sso } from "@better-auth/sso";
import { jwt, organization } from "better-auth/plugins";

// Schema generation must not import the Worker-only CIMD transport or make network calls.
const schemaOnlyMetadataFetcher = async () =>
  new Response("Schema-generation transport: network access is disabled.", { status: 503 });

export const auth = betterAuth({
  appName: "GearStock",
  baseURL: "https://schema.gearstock.invalid",
  basePath: "/api/auth",
  secret: "schema-generation-only-secret-not-used-at-runtime",
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false,
    minPasswordLength: 12,
  },
  disabledPaths: ["/token"],
  plugins: [
    jwt({ disableSettingJwtHeader: true }),
    organization({ creatorRole: "admin", allowUserToCreateOrganization: true }),
    mcp({
      loginPage: "/sign-in",
      consentPage: "/consent",
      resource: "https://schema.gearstock.invalid/mcp",
      scopes: ["openid", "profile", "email", "mcp:read", "mcp:write"],
    }),
    cimd({
      fetchClientMetadataResource: schemaOnlyMetadataFetcher,
      metadataProfile: "mcp-2026-07-28",
    }),
    sso(),
  ],
});
