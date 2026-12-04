# Step 14 resources

Step 14 has its own Worker, D1 database, Neon branch, shared/enterprise Hyperdrive instances, Settings KV, and two Queues. Do not reuse Step 12 resources.

## Cloudflare Queues and Workflows

The order-import queues are Step 14-specific. Create them:

```powershell
npx wrangler queues create learn-mcp-step-14-order-imports
npx wrangler queues create learn-mcp-step-14-order-imports-dlq
```

The sales report Workflow is declared in `wrangler.jsonc`. Wrangler creates or updates it on deploy using the `SalesReportWorkflow` class and `SALES_REPORT` binding. Its instance name is `learn-mcp-step-14-sales-report`.

## D1 and Neon

Create a fresh D1 database:

```powershell
npx wrangler d1 create gearstock-auth-step-14
```

Paste the returned ID into `wrangler.jsonc`, then generate Better Auth's exact schema:

```powershell
npm install
npx auth generate
npx wrangler d1 migrations apply AUTH_DB --local
npx wrangler d1 migrations apply AUTH_DB --remote
```

Create a new Neon branch named `step-14` from Step 12's branch. Create new shared and enterprise Hyperdrive configurations for that branch and update their IDs in `wrangler.jsonc`. Hyperdrive query caching must remain off. Apply the committed SQL migrations with `npm run db:migrate`, using the git-ignored `.migration.env` file. The Worker receives only the Better Auth secret through `.dev.vars`, never the Neon admin URL.

Create a new Settings KV namespace for Step 14 and replace the placeholder ID. Set `BETTER_AUTH_SECRET` through `wrangler secret put` for deployment, and configure the production `AUTH_BASE_URL`, `MCP_RESOURCE` and `PUBLIC_BASE_URL`.

## Sales report lifecycle

- `start_sales_report` accepts a half-open date range (`periodStart` inclusive, `periodEnd` exclusive) no longer than 366 days and returns immediately with a run ID.
- The Workflow reads Neon order lines in keyset-paginated pages of 500, aggregates totals, monthly revenue, top products and top customers, and stores a report draft.
- The instance waits up to 24 hours for an owner/admin to call `approve_report`.
- Before publishing, the Workflow re-checks that the starter is still a company member and the approver is still an owner/admin. Removal or demotion results in a refused report.
- `get_report_status` only exposes report runs started by the current user in the selected company. The report's database row is protected by forced RLS.

## Migration secrets

Create `.migration.env` from `.migration.env.example` and put the disposable Step 14 Neon admin connection string there. Do not put it in `.dev.vars`; Wrangler injects values from `.dev.vars` into the Worker runtime.


## MCP Tasks extension (2026-07-28)

The Worker implements io.modelcontextprotocol/tasks. It advertises the capability, returns task handles only when the caller declares the capability on that request, and maps each task ID to the report Workflow instance ID. The supported methods are tasks/get, tasks/update and tasks/cancel. The completed CallToolResult is included in tasks/get; the superseded tasks/result and tasks/list methods are not implemented.

Every task read, update and cancellation is scoped to both the selected company and the user who started the report. Cancellation marks the durable report row cancelled and calls WorkflowInstance.terminate(). Clients without Tasks support retain start_sales_report, get_report_status and confirm_report_period fallback tools.

Periods longer than 366 days pause at input_required with an elicitation form. The same user must confirm. While the Workflow waits, it rechecks D1 membership every five minutes for up to 24 hours; it cancels if the starter is removed. It checks membership again after receiving the answer and before processing. The report still requires a current company admin to approve publication.

The Task Status MCP App can be opened from report-start/status results, refresh a task by run ID, confirm or cancel a long report, and request admin approval. Verify the widget inside the actual MCP clients; the local build is not proof of host UI behavior.
