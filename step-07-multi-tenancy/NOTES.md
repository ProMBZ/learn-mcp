Live MCP URL: pending deployment

# Step 07: Multi-Tenant GearStock Architecture

## Goal

Resolve one tenant context per request, route shared and dedicated customers to their own Neon connection, and centralize company settings and membership management.

## Implementation

- Worker: learn-mcp-step-07
- Shared tier: HYPERDRIVE_SHARED + forced RLS
- Enterprise tier: HYPERDRIVE_ENTERPRISE + its dedicated Neon database
- Tenant source: verified OAuth org claim + D1 membership lookup + D1 tier registry
- Tenant-scoped helpers: tenantKey, tenantObjectName, TenantEnvelope
- Company tools: list_my_companies, settings, invite_member and remove_member
- Invites: single-use, hashed token, seven-day expiry, no email sending; acceptance requires a signed-in, verified email match
- Settings: Neon tenant_settings table with RLS, cached in Workers KV by company ID

## One-time setup

See DB-ROUTING.md and TENANCY.md. Create separate shared and enterprise Neon databases/branches, apply all migrations to both, create separate Hyperdrive configurations, create the SETTINGS KV namespace and apply the two D1 SQL files. The enterprise Hyperdrive ID is a separate database connection, not a second URL to the shared database.

## Run

```powershell
npm install
npm run typecheck
npm test
npm run dev
```

## Verification status

Implementation committed; database routing, D1 migrations, cross-tenant tests and client verification have not yet been run. Configure the D1 tier registry and Hyperdrive bindings before trying a tenant with enterprise tier.

| Check | Status |
| --- | --- |
| Code committed | Complete |
| Shared and enterprise databases created | Pending |
| Same migrations applied to both | Pending |
| Hyperdrive bindings configured | Pending |
| D1 tenant routing and invitations SQL applied | Pending |
| Settings KV namespace configured | Pending |
| npm install/typecheck/tests | Pending |
| Cross-tenant matrix | Pending |
| Claude connection | Pending |
| ChatGPT connection | Deferred |

## Cloudflare free-plan note

Some older step URLs may no longer respond because the Cloudflare free plan limits the account to 11 Workers. When newer Workers were deployed, older Workers were removed or replaced. Treat the live URL recorded in each current `NOTES.md` as authoritative; a missing older URL is an infrastructure-plan limitation, not a failed MCP implementation.

## Reflection

Complete after exercising both tenant tiers and the invite flow:

- What I learned:
- What was hard and how I got past it:
- What I will learn next on my own:
