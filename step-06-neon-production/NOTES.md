Live MCP URL: https://learn-mcp-step-06.ai-coders.workers.dev/mcp

# Step 06: Production Data Tools on Neon

## Goal

Use Hyperdrive, enforce forced row-level security, and add safe pagination and transactional order creation.

## Implementation

- Worker: learn-mcp-step-06
- Runtime database driver: node-postgres (pg) over Hyperdrive
- App role: gearstock_app, not a table owner and not BYPASSRLS
- RLS: enabled and forced on all normalized sales tables and staging.flat_sales
- Tenant context: set_config('app.tenant_id', orgId, true) inside each transaction
- Tools: list_orders, get_sales_summary and create_order
- RLS matrix: test/data-matrix.ts uses a real disposable Neon branch

## Setup

1. Create a separate Neon branch for Step 06.
2. Set NEON_ADMIN_DATABASE_URL in the ignored .dev.vars file for schema migrations.
3. Run db/ROLE-SETUP.sql in the Neon SQL editor, replacing the password.
4. Run npm run db:migrate, then seed your company with npm run db:seed -- <org-id>.
5. Create Hyperdrive with the gearstock_app connection string and put its ID in wrangler.jsonc.
6. Set TEST_DATABASE_URL to the least-privilege app role on a disposable test branch.

## Local verification

\`\`\`powershell
npm install
npm run typecheck
npm test
npm run test:matrix
npm run dev
\`\`\`

## Verification status

Step 06 is deployed with its existing Hyperdrive configuration and the upgraded GearStock OAuth UI. The Neon migration runner confirms the staging, normalized-schema and forced-RLS migrations are already applied on the configured branch.

| Check | Status |
| --- | --- |
| Code and UI deployment configuration | Complete |
| Neon branch and role configured | Configured |
| RLS migration applied | Complete: 003_forced_rls.sql |
| Hyperdrive ID configured | Complete: existing Hyperdrive preserved |
| npm install/typecheck | Complete |
| npm test | Pending targeted runtime verification |
| RLS data matrix | Pending |
| Worker deployment | Complete: version `350a9207-926b-468f-843c-0745aab5a7e7` |
| Verified identity tool | Complete: `who_am_i` uses OAuth claims only |
| Streamable HTTP probe | Fixed: `GET /mcp` now reaches MCP auth and returns the OAuth challenge instead of 405 |
| Hyperdrive origin | Corrected to the main GearStock Neon branch; query caching disabled |
| Authenticated tenant data | Verified: 14 orders and 8 products visible through the restricted role with tenant context |
| Authorization UI | Refined to a compact white, low-noise surface with clearer contrast and spacing |
| OAuth discovery and sign-in page | Passed: live endpoints return 200 |
| Claude connection | Pending |
| ChatGPT connection | Deferred |

## Cloudflare free-plan note

Some older step URLs may no longer respond because the Cloudflare free plan limits the account to 11 Workers. When newer Workers were deployed, older Workers were removed or replaced. Treat the live URL recorded in each current `NOTES.md` as authoritative; a missing older URL is an infrastructure-plan limitation, not a failed MCP implementation.

## Reflection

Complete in your own words after the RLS tests and client checks:

- What I learned:
- What was hard and how I got past it:
- What I will learn next on my own:
