# Step 13 resources

Step 13 has its own Worker, D1 database, Neon branch, shared/enterprise Hyperdrive instances, Settings KV, and two Queues. Do not point it at Step 13 resources.

## Cloudflare Queues and Workflows

The order-import queues are Step 13-specific. Create them:

```powershell
npx wrangler queues create learn-mcp-step-13-order-imports
npx wrangler queues create learn-mcp-step-13-order-imports-dlq
```

The sales report Workflow is declared in `wrangler.jsonc`. Wrangler creates or updates it on deploy using the `SalesReportWorkflow` class and `SALES_REPORT` binding. Its instance name is `learn-mcp-step-13-sales-report`.

## D1 and Neon

Create a fresh D1 database:

```powershell
npx wrangler d1 create gearstock-auth-step-13
```

Paste the returned ID into `wrangler.jsonc`, then generate Better Auth's exact schema:

```powershell
npm install
npx auth generate
npx wrangler d1 migrations apply AUTH_DB --local
npx wrangler d1 migrations apply AUTH_DB --remote
```

Create a new Neon branch named `step-13` from Step 13's branch. Create new shared and enterprise Hyperdrive configurations for that branch and update their IDs in `wrangler.jsonc`. Hyperdrive query caching must remain off. Apply the committed SQL migrations with `npm run db:migrate`, using the git-ignored `.migration.env` file. The Worker receives only the Better Auth secret through `.dev.vars`, never the Neon admin URL.

Create a new Settings KV namespace for Step 13 and replace the placeholder ID. Set `BETTER_AUTH_SECRET` through `wrangler secret put` for deployment, and configure the production `AUTH_BASE_URL`, `MCP_RESOURCE` and `PUBLIC_BASE_URL`.

## Sales report lifecycle

- `start_sales_report` accepts a half-open date range (`periodStart` inclusive, `periodEnd` exclusive) no longer than 366 days and returns immediately with a run ID.
- The Workflow reads Neon order lines in keyset-paginated pages of 500, aggregates totals, monthly revenue, top products and top customers, and stores a report draft.
- The instance waits up to 24 hours for an owner/admin to call `approve_report`.
- Before publishing, the Workflow re-checks that the starter is still a company member and the approver is still an owner/admin. Removal or demotion results in a refused report.
- `get_report_status` only exposes report runs started by the current user in the selected company. The report's database row is protected by forced RLS.

## Migration secrets

Create `.migration.env` from `.migration.env.example` and put the disposable Step 13 Neon admin connection string there. Do not put it in `.dev.vars`; Wrangler injects values from `.dev.vars` into the Worker runtime.
