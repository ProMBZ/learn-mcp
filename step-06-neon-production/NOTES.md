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
| RLS data matrix | Pending independent cross-company test |
| Worker deployment | Complete: version `5fe8325f-a1a8-4e0d-8690-c56e52b92583` |
| Verified identity tool | Complete: `who_am_i` uses OAuth claims only |
| Streamable HTTP probe | Fixed: `GET /mcp` now reaches MCP auth and returns the OAuth challenge instead of 405 |
| Hyperdrive origin | Corrected to the main GearStock Neon branch; query caching disabled |
| Authenticated tenant data | Verified: 14 orders and 8 products visible through the restricted role with tenant context |
| Authorization UI | Refined to a compact white, low-noise surface with clearer contrast and spacing |
| Claude/ChatGPT structured output | Improved: order and summary rows are now included in human-readable text as well as structuredContent |

## Client verification

- ChatGPT: 4/4 MCP calls passed; 10 orders, 5 monthly revenue rows and 8 product rows returned.
- Claude: 4/4 MCP calls passed with full order and analytics rows visible.
- Company used: `o0VBbqaUY7qXhgA4OSruNsxYopgYf0qc`; role: `admin`.
- No company ID was supplied to any tool call.
- Orders, monthly revenue and product revenue reconciled to `1,203.50`.
- OAuth discovery and the sign-in page returned HTTP 200.
- Independent cross-company RLS testing remains a separate evidence item.

Evidence screenshots:

- [Claude verification](./claude.png)
- [ChatGPT verification](./chatgpt.png)

## Cloudflare free-plan note

Some older step URLs may no longer respond because the Cloudflare free plan limits the account to 11 Workers. When newer Workers were deployed, older Workers were removed or replaced. Treat the live URL recorded in each current `NOTES.md` as authoritative; a missing older URL is an infrastructure-plan limitation, not a failed MCP implementation.

The older verification URL could not be relied on after Workers were replaced under the free-plan limit. Use the live URL at the top of this file for grading and screenshots.

## Reflection

Complete in your own words after the RLS tests and client checks:

- What I learned:
- What was hard and how I got past it:
- What I will learn next on my own:
