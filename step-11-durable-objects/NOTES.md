Live MCP URL: pending deployment

# Step 11: Per-user State with Durable Objects

## Goal

Give each signed-in user a private order draft and a durable write-rate window. The Durable Object identity includes both the verified user and selected company.

## Implementation

- Worker: learn-mcp-step-11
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

Apply db/migrations/007_order_draft_idempotency.sql to the shared and enterprise Neon databases. The Wrangler config defines the SQLite-backed Durable Object class and its first migration tag.

## Verification status

Implementation committed; not yet installed, typechecked, tested in workerd or deployed.

| Check | Status |
| --- | --- |
| Durable Object class and migration | Pending |
| Draft expiry alarm | Pending |
| Per-user/company isolation | Pending |
| Rate limit persistence | Pending |
| Idempotent order submit | Pending |
| Neon migration | Pending |
| npm install/typecheck/tests | Pending |
| Claude / ChatGPT verification | Pending |

## Cloudflare free-plan note

Some older step URLs may no longer respond because the Cloudflare free plan limits the account to 11 Workers. When newer Workers were deployed, older Workers were removed or replaced. Treat the live URL recorded in each current `NOTES.md` as authoritative; a missing older URL is an infrastructure-plan limitation, not a failed MCP implementation.

## Reflection

Complete after testing drafts with two users and two companies:

- What I learned:
- What was hard and how I got past it:
- What I will learn next on my own:
