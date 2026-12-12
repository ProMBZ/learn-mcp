Live MCP URL: https://learn-mcp-step-11.muhammad-dev.workers.dev/mcp

## Infrastructure layout

Step 11 uses separate shared and Enterprise Hyperdrive resources in the Aicoders123 Cloudflare account: `0b21599eb24d42db801aaee1a7b3fc1e` for the shared Neon branch and `28730a300c05407f9f64ae578a5c9474` for the dedicated Enterprise Neon branch. GearStock environments are distributed across three free Cloudflare accounts to stay within account-level Hyperdrive limits. These resources use disabled SQL caching; provider activity may show as inactive until the Worker receives traffic.

# Step 11: Per-user State with Durable Objects

## Goal

Give each signed-in user a private order draft and a durable write-rate window. The Durable Object identity includes both the verified user and selected company.

## Implementation

- Worker: learn-mcp-step-11
- Cloudflare account: `63359599463c0199c053fe909b106336`
- Cloudflare deployment: `https://learn-mcp-step-11.muhammad-dev.workers.dev`
- D1 auth database: `gearstock-auth-step-11` (`4f488db3-1edd-43ff-99a8-c37d92fc01fd`)
- Settings KV namespace: `524b8d875d094dc397519f134cfcc30b`
- Shared Neon branch: `step-11` in project `GearStock`
- Enterprise Neon branch: `step-11-enterprise` in project `gearstock-step-07-enterprise`
- Hyperdrive caching: disabled for both Neon bindings
- Authorization UI: restored to the verified Step 10 GearStock light theme, with logo asset and OAuth discovery routes
- CIMD transport: uses the verified native HTTPS fetch implementation from Steps 8–10; ChatGPT client metadata fetch verified successfully
- Demo data: seeded the authenticated company `brci1TMDGLJ2zMzQrPvtdz1Kv5U14hSE` with the repository demo customers, products, orders, policies and embeddings for verification
- Password policy: five-character minimum enforced by both Better Auth and the sign-in UI
- MCP widgets: refreshed the orders table, sales chart, and order form with responsive cards, status colors, empty states, accessible controls, and reduced-motion support
- Durable Object: UserState (SQLite-backed)
- Name: tenantObjectName(org) + user ID; separate state for the same person in different companies
- Draft tools: add_to_draft, view_order_draft, clear_order_draft, submit_order_draft
- Expiry: draft expires after 24 hours and is removed by a Durable Object alarm
- Rate limit: 12 write operations per minute for each user/company pair
- Idempotency: orders.draft_id plus a unique (org_id,draft_id) index makes repeated submit calls return the existing order
- Existing MCP Apps, Skills, semantic retrieval and sales tools remain available

## Run

    npm install
    npm run typecheck
    npm test
    npm run dev

## Migration

Applied `db/migrations/007_order_draft_idempotency.sql` to the shared and enterprise Neon branches. The Wrangler config defines the SQLite-backed Durable Object class and its first migration tag. Better Auth migrations `0000_better_auth.sql`, `0003_reconcile_better_auth_identifiers.sql`, `0004_fix_better_auth_column_casing.sql`, and `0005_tenant_routing_and_invitations.sql` are applied to the remote Step 11 D1 database.

## Verification status

Worker deployed and native widget verification completed in Claude and ChatGPT.

| Check | Status |
| --- | --- |
| Durable Object class and migration | Deployed |
| Draft expiry alarm | Pending |
| Per-user/company isolation | Pending |
| Rate limit persistence | Pending |
| Idempotent order submit | Pending |
| Neon migration | Applied to shared and enterprise branches |
| npm install/typecheck/tests | `npm run typecheck` passed; full test/live verification pending |
| Claude / ChatGPT verification | Native widgets passed in both clients |

## Widget verification

- `list_orders`: native recent-orders widget rendered successfully with 10 company-scoped orders, totals, statuses and pagination.
- `get_sales_summary`: native monthly-sales widget rendered successfully with company-scoped revenue data.
- `open_order_form`: native order-entry widget rendered successfully without creating an order.
- No company ID was supplied manually, and no order was submitted without confirmation.
- Evidence: `claude.png` and `chatgpt.png` are saved in this folder.
- The demo dataset contains future-dated sample orders through April 2027; treat those dates as test fixtures, not production sales history.
- Step 11's checklist requires screenshots; no separate defense video is required by the step README.

## Reflection

Complete after testing drafts with two users and two companies:

- What I learned:
- What was hard and how I got past it:
- What I will learn next on my own:
