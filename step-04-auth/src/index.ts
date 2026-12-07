import { requireMcpAuth } from "@better-auth/mcp";
import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import { createMcpHandler } from "agents/mcp/server";
import { createAuth } from "./auth";
import { consentPage, errorPage, organizationPickerPage, signInPage } from "./pages";
import { createServer } from "./server";
import { ORG_CLAIM, type AuthenticatedUser, type Env } from "./types";

function signedOAuthQuery(url: URL): string {
  const signed = new Set(["sig", "ba_param", ...url.searchParams.getAll("ba_param")]);
  return new URLSearchParams([...url.searchParams].filter(([key]) => signed.has(key))).toString();
}
async function getConsentPage(request: Request, auth: ReturnType<typeof createAuth>): Promise<Response> {
  const query = signedOAuthQuery(new URL(request.url));
  const context = await auth.$context;
  const verified = await verifyOAuthQueryParams(query, context.secret);
if (!verified) return errorPage("The signed OAuth request is invalid or expired.");
const verifiedParams = new URLSearchParams(query);
  const clientId = verifiedParams.get("client_id");
  if (!clientId) return errorPage("The OAuth request has no client identifier.");
  try {
    const client = await auth.api.getOAuthClientPublic({ query: { client_id: clientId }, headers: request.headers });
    const redirectUri = verifiedParams.get("redirect_uri") ?? "";
    let clientHost = clientId;
    let redirectHost = redirectUri;
    try { clientHost = new URL(clientId).host; } catch { /* native client identifier */ }
    try { redirectHost = new URL(redirectUri).host || redirectUri; } catch { /* custom scheme */ }
    return consentPage(client.client_name || "Unverified MCP client", clientHost, redirectHost, verifiedParams.get("scope") ?? "", query);
  } catch {
    return errorPage("The client could not be verified for this authorization request.", 403);
  }
}
async function getOrganizationPicker(request: Request, auth: ReturnType<typeof createAuth>): Promise<Response> {
  const query = signedOAuthQuery(new URL(request.url));
  const organizations = await auth.api.listOrganizations({ headers: request.headers });
  if (!organizations.length) return errorPage("Your account has no company. Contact GearStock support.", 403);
  return organizationPickerPage(organizations.map((org) => ({ id: org.id, name: org.name })), query);
}
async function handleMcp(request: Request, env: Env, ctx: ExecutionContext, auth: ReturnType<typeof createAuth>): Promise<Response> {
  const protectedHandler = requireMcpAuth(auth, async (incoming, claims) => {
    const userId = typeof claims.sub === "string" ? claims.sub : "";
    const claim = claims[ORG_CLAIM];
    const orgId = typeof claim === "string" ? claim : "";
    if (!userId || !orgId) return Response.json({ error: "Access token is missing its signed user or company claim." }, { status: 403 });

    // Membership and role are intentionally refreshed on every MCP request.
    const member = await env.AUTH_DB.prepare(
      'SELECT role FROM member WHERE "organizationId" = ?1 AND "userId" = ?2 LIMIT 1',
    ).bind(orgId, userId).first<{ role: string }>();
    if (!member) return Response.json({ error: "You are no longer a member of the selected GearStock company." }, { status: 403 });

    const role = member.role === "owner" || member.role === "admin" ? member.role : "member";
    const props: AuthenticatedUser = { userId, orgId, role };
    const mcp = createMcpHandler(createServer, {
      route: "/mcp",
      legacy: "reject",
      authContext: { props: { ...props } },
    });
    return mcp(incoming, env, ctx);
  }, {
    resource: env.MCP_RESOURCE,
    requiredScopes: ["mcp:read"],
    challengeScopes: ["openid", "profile", "mcp:read"],
  });
  return protectedHandler(request);
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/gearstock-logo.png" && request.method === "GET") {
      return env.ASSETS.fetch(request);
    }
    const auth = createAuth(env);
    // Better Auth serves OAuth provider metadata under its base path and
    // protected-resource metadata at the public RFC 9728 well-known paths.
    // Forward both families so remote MCP clients can discover OAuth without
    // manually entering authorization endpoints.
    if (
      url.pathname.startsWith("/api/auth/") ||
      url.pathname === "/.well-known/oauth-protected-resource" ||
      url.pathname === "/.well-known/oauth-protected-resource/mcp" ||
      url.pathname === "/.well-known/oauth-authorization-server" ||
      url.pathname === "/.well-known/oauth-authorization-server/api/auth" ||
      url.pathname === "/.well-known/openid-configuration" ||
      url.pathname === "/.well-known/openid-configuration/api/auth"
    ) return auth.handler(request);
    if (url.pathname === "/sign-in" && request.method === "GET") return signInPage(url);
    if (url.pathname === "/consent" && request.method === "GET") return getConsentPage(request, auth);
    if (url.pathname === "/select-organization" && request.method === "GET") return getOrganizationPicker(request, auth);
    if (url.pathname === "/" && request.method === "GET") {
      return Response.json({ service: "GearStock OAuth Notes MCP", status: "ok", mcpEndpoint: "/mcp", authorization: "/api/auth" });
    }
    if (url.pathname === "/mcp" && request.method === "POST") return handleMcp(request, env, ctx, auth);
    if (url.pathname === "/mcp") return new Response("MCP endpoint accepts POST only.", { status: 405 });
    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
