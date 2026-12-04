# Step 12 resources

This step has its own Worker, D1 database, Neon branch, Hyperdrive configuration and two Queues. Do not reuse Step 11 resources.

## Cloudflare Queues

From this directory, create both queues:

```powershell
npx wrangler queues create learn-mcp-step-12-order-imports
npx wrangler queues create learn-mcp-step-12-order-imports-dlq
```

The Wrangler file binds the first as both producer and consumer, and the second as the dead-letter consumer. The Worker expects each failed delivery to be retried five times before Cloudflare moves it to the DLQ.

## D1 and Neon

Create a fresh D1 database:

```powershell
npx wrangler d1 create gearstock-auth-step-12
```

Paste the returned ID into `wrangler.jsonc`, then generate Better Auth's exact schema (do not hand-write a partial auth schema):

```powershell
npm install
npx auth generate
npx wrangler d1 migrations apply AUTH_DB --local
npx wrangler d1 migrations apply AUTH_DB --remote
```

Create a new Neon branch named `step-12` from Step 11's branch. Create new shared and enterprise Hyperdrive configurations for that branch and update the two IDs in `wrangler.jsonc`. Hyperdrive query caching must remain off. Apply the committed SQL migrations with `npm run db:migrate`, using a git-ignored `.migration.env` containing `NEON_ADMIN_DATABASE_URL`; the Worker itself must never receive that admin URL.

Create a new Settings KV namespace for Step 12 and replace the placeholder ID. Keep `NEON_ADMIN_DATABASE_URL` only in `.migration.env`; Wrangler loads every `.dev.vars` entry into the Worker runtime. Set `BETTER_AUTH_SECRET` with `wrangler secret put` and configure the real `AUTH_BASE_URL`, `MCP_RESOURCE` and `PUBLIC_BASE_URL` for your deployment.

## CSV format

Each data row is one single-line order. Use the exact header:

```csv
order_id,order_date,status,customer_id,product_id,quantity,unit_price
```

The customer and product IDs must already exist in the selected company's catalogue. Historical `unit_price` is taken from the CSV; it is validated and stored on the order line. The import limit is 200 KB and 5,000 rows. Unknown customers/products, duplicate order IDs and invalid row values are reported as failed rows; they do not fail the whole import.

## Retry behavior

Database/network errors retry the Queue message. Validation failures, unknown catalogue IDs and duplicate order IDs are recorded as failed rows and acknowledged. If the starter is removed or demoted from owner/admin, the next row check refuses the remaining import and records a reason. A DLQ consumer records rows whose message exhausted its retry count so the import cannot remain queued forever.

# Step 14 resources

Step 14 is an independent Worker with its own D1, Neon branch, shared and enterprise Hyperdrive, Settings KV, Queues, and Workflow binding. Do not reuse Step 13 resources.

## Cloudflare resources

Create dedicated import queues:

```powershell
npx wrangler queues create learn-mcp-step-14-order-imports
npx wrangler queues create learn-mcp-step-14-order-imports-dlq
```

Create the Step 14 D1 database and update the ID in `wrangler.jsonc`:

```powershell
npx wrangler d1 create gearstock-auth-step-14
npx wrangler kv namespace create gearstock-settings-step-14
```

The Workflow binding is named `SALES_REPORT`; its class is `SalesReportWorkflow` and its instance name is `learn-mcp-step-14-sales-report`.

## Database resources

Create a fresh Neon branch named `step-14` from Step 13's branch. Create separate shared and enterprise Hyperdrive configurations, disable Hyperdrive query caching, and paste the returned IDs into `wrangler.jsonc`. Apply migrations using a git-ignored `.migration.env` file with `NEON_ADMIN_DATABASE_URL`. Do not put the admin URL in `.dev.vars`; Wrangler exposes `.dev.vars` values to the Worker.

Generate the Better Auth schema, apply D1 migrations, and run `npm run db:migrate` for the Neon migrations. Use a disposable test database before any production deployment.

## Tasks lifecycle

The server advertises `io.modelcontextprotocol/tasks` and returns task handles only when the individual `tools/call` request declares that capability. It implements `tasks/get`, `tasks/update`, and `tasks/cancel`; task IDs are the report Workflow IDs.

Task reads and mutations are limited to the same company and user who started the report. Cancellation marks the report row and terminates its Workflow. No task enumeration endpoint is exposed.

A report spanning more than one year pauses at `input_required`. The same user must confirm through a task input response or the `confirm_report_period` fallback tool. The Workflow rechecks D1 membership every five minutes for up to 24 hours, and again after confirmation. It cancels if the starter is removed. Before publication, the Workflow rechecks the starter and the approving company admin.

## Verification

Run `npm run typecheck`, `npm test`, then verify Tasks behavior against a 2026-07-28-compatible MCP client. Include a normal client without Tasks support and confirm that the fallback tools still work. A local unit test is not evidence that Claude or ChatGPT render the Task Status App; verify the actual host clients before submission.
