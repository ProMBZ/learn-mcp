# Step 14 resource setup

The Worker has separate D1, Neon, Hyperdrive, KV, Queue, and Workflow resources. Use placeholders in Wrangler until the resources are created in the connected Cloudflare and Neon accounts.

1. Create D1 `gearstock-auth-step-14` and a KV namespace for Step 14. Paste the returned IDs into `wrangler.jsonc`.
2. Create a Neon branch `step-14` from Step 13's branch. Configure separate shared and enterprise Hyperdrive bindings to that branch, with query caching disabled.
3. Create both Queue names from the Wrangler config. The first is used for order imports and the second is the DLQ.
4. Configure the Workflow binding `SALES_REPORT` with class `SalesReportWorkflow`. Wrangler uses the name in `wrangler.jsonc`.
5. Set `BETTER_AUTH_SECRET` as a Wrangler secret. Set the final `AUTH_BASE_URL`, `MCP_RESOURCE` and `PUBLIC_BASE_URL` after deployment hostname is chosen.
6. Keep `NEON_ADMIN_DATABASE_URL` only in `.migration.env` for migrations. It must never be copied into `.dev.vars` or Worker secrets.

Generate the Better Auth D1 schema using the package's documented generator, then apply migrations. Run the Neon migrations with `npm run db:migrate` from this folder. Use a disposable branch for tests; do not share Step 13's production branch.
