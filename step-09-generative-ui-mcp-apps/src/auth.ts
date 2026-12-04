import { betterAuth } from "better-auth";
import { mcp } from "@better-auth/mcp";
import { cimd } from "@better-auth/cimd";
import { sso } from "@better-auth/sso";
import { jwt, organization } from "better-auth/plugins";
import { fetchClientMetadataResource } from "./cimd-fetch";
import type { Env } from "./types";
import { ORG_CLAIM } from "./types";

export function createAuth(env: Env) {
  let auth: ReturnType<typeof betterAuth>;
  auth = betterAuth({
    appName: "GearStock",
    baseURL: env.AUTH_BASE_URL,
    basePath: "/api/auth",
    secret: env.BETTER_AUTH_SECRET,
    database: env.AUTH_DB,
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
      minPasswordLength: 12,
    },
    advanced: {
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
    },
    disabledPaths: ["/token"],
    databaseHooks: {
      user: {
        create: {
          after: async (user) => {
            const suffix = crypto.randomUUID().replace(/-/g, "").slice(0, 10);
            const name = user.name.trim() || user.email.split("@")[0] || "Personal";
            await auth.api.createOrganization({
              body: { name: name + "'s GearStock", slug: "shop-" + suffix, userId: user.id },
            });
          },
        },
      },
      session: {
        create: {
          after: async (session) => {
            const typed = session as typeof session & { activeOrganizationId?: string | null };
            if (typed.activeOrganizationId) return;
            const membership = await env.AUTH_DB.prepare(
              'SELECT "organizationId" AS orgId FROM member WHERE "userId" = ?1 ORDER BY "createdAt" ASC LIMIT 1',
            ).bind(typed.userId).first<{ orgId: string }>();
            if (!membership) return;
            await env.AUTH_DB.prepare(
              'UPDATE session SET "activeOrganizationId" = ?1 WHERE token = ?2',
            ).bind(membership.orgId, typed.token).run();
          },
        },
      },
    },
    plugins: [
      jwt({ disableSettingJwtHeader: true }),
      organization({ creatorRole: "admin", allowUserToCreateOrganization: true }),
      mcp({
        loginPage: "/sign-in",
        consentPage: "/consent",
        resource: env.MCP_RESOURCE,
        scopes: ["openid", "profile", "email", "mcp:read", "mcp:write"],
        refreshTokenReuseInterval: 0,
        postLogin: {
          page: "/select-organization",
          shouldRedirect: async ({ session, headers, isContinuation }) => {
            const organizations = await auth.api.listOrganizations({ headers });
            const active = organizations.some((item) => item.id === session.activeOrganizationId);
            return !active || (!isContinuation && organizations.length > 1);
          },
          consentReferenceId: ({ session }) => {
            if (!session.activeOrganizationId) throw new Error("Choose a GearStock company before authorizing this connector.");
            return session.activeOrganizationId;
          },
        },
        customAccessTokenClaims: ({ referenceId }) => ({ [ORG_CLAIM]: referenceId }),
      }),
      cimd({
        fetchClientMetadataResource,
        metadataProfile: "mcp-2026-07-28",
        metadataStaleIfError: "6h",
        metadataFetchPolicy: {
          minimumFetchInterval: 1,
          maximumConcurrentFetches: 16,
          maximumConcurrentFetchesPerOrigin: 4,
          maximumFetchesPerMinute: 120,
          maximumFetchesPerOriginPerMinute: 30,
        },
      }),
      sso({
        providersLimit: async (user) => {
          const row = await env.AUTH_DB.prepare(
            'SELECT role FROM member WHERE "userId" = ?1 AND role IN (\'owner\', \'admin\') LIMIT 1',
          ).bind(user.id).first<{ role: string }>();
          return row ? 10 : 0;
        },
      }),
    ],
  });
  return auth;
}