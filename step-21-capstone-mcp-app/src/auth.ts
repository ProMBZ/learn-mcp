import { betterAuth } from "better-auth";
import { fetchClientMetadataResource } from "./cimd-fetch";
import { createAuthPlugins } from "./auth-plugins";
import type { Env } from "./types";

type DefaultOrganizationUser = { id: string; name: string; email: string };

export function createAuth(env: Env) {
  const authPlugins = createAuthPlugins(env.MCP_RESOURCE, fetchClientMetadataResource);

  // Typed deferred callback avoids recursive inference through auth.api.
  let createDefaultOrganization: (user: DefaultOrganizationUser) => Promise<void> = async () => {
    throw new Error("The organization initializer is not ready.");
  };

  const auth = betterAuth({
    appName: "GearStock Inventory",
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
    plugins: authPlugins.plugins,
  });

  createDefaultOrganization = async (user) => {
    const suffix = crypto.randomUUID().replace(/-/g, "").slice(0, 10);
    const name = user.name.trim() || user.email.split("@")[0] || "Personal";
    await auth.api.createOrganization({
      body: { name: name + "'s GearStock", slug: "shop-" + suffix, userId: user.id },
    });
  };

  authPlugins.setOrganizationLister(async (headers) => {
    const organizations = await auth.api.listOrganizations({ headers });
    return organizations.map(({ id }) => ({ id }));
  });

  return auth;
}
