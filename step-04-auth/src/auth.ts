import { betterAuth } from "better-auth";
import { mcp } from "@better-auth/mcp";
import { cimd } from "@better-auth/cimd";
import { sso } from "@better-auth/sso";
import { jwt, organization } from "better-auth/plugins";
import { fetchClientMetadataResource } from "./cimd-fetch";
import type { Env } from "./types";
import { ORG_CLAIM } from "./types";

type DefaultOrganizationUser = { id: string; name: string; email: string };
type OrganizationSummary = { id: string };

export function createAuth(env: Env) {
  // Typed deferred callbacks prevent recursive inference through auth.api.
  let createDefaultOrganization: (user: DefaultOrganizationUser) => Promise<void> = async () => {
    throw new Error("The organization initializer is not ready.");
  };
  let listUserOrganizations: (headers: Headers) => Promise<OrganizationSummary[]> = async () => [];

  const auth = betterAuth({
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
            await createDefaultOrganization({
              id: user.id,
              name: user.name,
              email: user.email,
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
            const organizations = await listUserOrganizations(headers);
            const active = organizations.some((item) => item.id === session.activeOrganizationId);
            return !active || (!isContinuation && organizations.length > 1);
          },
          consentReferenceId: ({ session }) => {
            if (!session.activeOrganizationId) throw new Error("Choose a GearStock company before authorizing this connector.");
            return session.activeOrganizationId as string;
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

  createDefaultOrganization = async (user) => {
    const suffix = crypto.randomUUID().replace(/-/g, "").slice(0, 10);
    const name = user.name.trim() || user.email.split("@")[0] || "Personal";
    await auth.api.createOrganization({
      body: { name: name + "'s GearStock", slug: "shop-" + suffix, userId: user.id },
    });
  };

  listUserOrganizations = async (headers) => {
    const organizations = await auth.api.listOrganizations({ headers });
    return organizations.map(({ id }) => ({ id }));
  };

  return auth;
}
