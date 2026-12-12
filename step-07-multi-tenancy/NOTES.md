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

Step 07 is deployed with the upgraded GearStock OAuth UI, Streamable HTTP discovery, and separate shared and Enterprise Hyperdrive bindings. The shared binding is `93e9ae7607084e3795f1ead22fefab9a`; the Enterprise binding is `0bef97dffff947a9be722148da9256f0`. The configured Neon tenant migrations are applied to the corresponding shared and dedicated branches. The live resource mapping has been tested by the owner. A rollback-only two-company database matrix now exists in `test/data-matrix.ts` and is wired for Steps 7–20. It passed against the existing Step 7 shared and dedicated branches using the non-owner `gearstock_app` role; all fixtures were rolled back.

| Check | Status |
| --- | --- |
| Code and UI deployment configuration | Complete |
| Shared database configured | Complete |
| Enterprise database/config | Complete: separate Neon branch and Hyperdrive target |
| Same migrations applied to both | Verified on shared and dedicated branches |
| Hyperdrive bindings configured | Complete: shared and Enterprise targets are distinct |
| D1 tenant routing and invitations SQL applied | Complete: migration `0005_tenant_routing_and_invitations.sql` |
| Settings KV namespace configured | Complete: existing `SETTINGS` binding |
| npm install/typecheck | Complete |
| npm test | Pending targeted runtime verification |
| Cross-tenant matrix implementation | Complete: rollback-only shared/dedicated test wired |
| Cross-tenant matrix live run | Passed on shared and dedicated Step 7 branches; fixtures rolled back |
| Carried-forward matrix Steps 8–17 | Passed on each existing shared and Enterprise branch; fixtures rolled back |
| Carried-forward matrix Steps 18–20 | Passed after runtime-role and migration repair; fixtures rolled back |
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
- Enterprise routing and independent cross-tenant database isolation passed in the rollback-only matrix.
- The same matrix passed on the existing Step 8–20 shared and Enterprise branches. Step 20 migrations were applied
  to both branches, and five production Hyperdrive configs were updated to the non-owner `gearstock_app` role.

Evidence screenshots:

- [Claude verification](./claude.png)
- [ChatGPT verification](./chatgpt.png)

## Reflection

The multi-tenant work is complete for the tested shared and dedicated branches. The invite flow remains documented as a
separate product path; no unexecuted invite result is claimed here.

- What I learned: Tenant context has to come from verified OAuth and be reused consistently for the database, settings,
  membership checks and every background envelope; caller-supplied company IDs are not an acceptable shortcut.
- What was hard and how I got past it: The difficult part was proving that shared and dedicated databases were genuinely
  different and that a non-owner runtime role could not cross the boundary. I added a rollback-only two-company matrix,
  repaired the runtime-role and migration gaps in the later branches, ran the matrix across Steps 7–20, and verified that
  reads, updates, deletes and RLS-protected inserts stay isolated.
- What I will learn next on my own: How to turn the same tenant matrix into a repeatable CI and staging acceptance suite
  for future client deployments.
