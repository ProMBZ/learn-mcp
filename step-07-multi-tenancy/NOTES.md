Live MCP URL: https://learn-mcp-step-07.ai-coders.workers.dev/mcp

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

Step 07 is deployed with the upgraded GearStock OAuth UI, Streamable HTTP discovery, and the existing shared Hyperdrive binding. The configured Neon tenant migrations are already applied. The current enterprise binding still references the same existing Hyperdrive config, so dedicated enterprise-database isolation remains to be completed before claiming the enterprise tier is verified.

| Check | Status |
| --- | --- |
| Code and UI deployment configuration | Complete |
| Shared database configured | Complete |
| Enterprise database/config | Pending separate Hyperdrive target |
| Same migrations applied to both | Pending enterprise target |
| Hyperdrive bindings configured | Shared complete; enterprise currently points to shared config |
| D1 tenant routing and invitations SQL applied | Complete: migration `0005_tenant_routing_and_invitations.sql` |
| Settings KV namespace configured | Complete: existing `SETTINGS` binding |
| npm install/typecheck | Complete |
| npm test | Pending targeted runtime verification |
| Cross-tenant matrix | Pending |
| Worker deployment | Complete: version `6bbaf574-7e18-4213-92f3-cb05f7eb1493` |
| D1 tenant routing/invitation tables | Complete: migration `0005_tenant_routing_and_invitations.sql` |
| Verified identity tool | Complete: `who_am_i` reports OAuth user, company, role and tier |
| Claude-readable tenant output | Complete: company and settings values are included in text as well as structuredContent |
| OAuth discovery and sign-in page | Passed: live endpoints return 200 |
| Claude connection | Complete: 3/3 MCP calls passed |
| ChatGPT connection | Complete: 3/3 MCP calls passed |

## Client verification

- Authenticated company: `lM8YgWx118CX42oHy0XCExi0qfcEPWAc`.
- Role: `admin`; tier: `shared`.
- `who_am_i`, `list_my_companies` and `get_company_settings`: 3/3 passed in both clients.
- Settings returned: USD, fiscal year start January (`1`), sales threshold `$0.00`.
- No company or user ID was manually supplied; the OAuth-selected tenant resolved every result.
- Enterprise routing and independent cross-tenant isolation remain untested limitations.

Evidence screenshots:

- [Claude verification](./claude.png)
- [ChatGPT verification](./chatgpt.png)

## Cloudflare free-plan note

Some older step URLs may no longer respond because the Cloudflare free plan limits the account to 11 Workers. When newer Workers were deployed, older Workers were removed or replaced. Treat the live URL recorded in each current `NOTES.md` as authoritative; a missing older URL is an infrastructure-plan limitation, not a failed MCP implementation.

The current Step 07 URL is authoritative. Older verification URLs may not work after Workers were replaced under the free-plan limit.

## Reflection

Complete after exercising both tenant tiers and the invite flow:

- What I learned:
- What was hard and how I got past it:
- What I will learn next on my own:
