# Step 14: MCP Tasks over durable sales report Workflows

Step 14 is an independent Worker. It has its own D1 database, Neon branch, shared/enterprise Hyperdrive configuration, Settings KV, Queues, and Workflow binding. Do not point it at Step 13's resources.

## Cloudflare resources

Create the D1 database, KV namespace, and both Queues:

```powershell
npx wrangler d1 create gearstock-auth-step-14
npx wrangler kv namespace create gearstock-settings-step-14
npx wrangler queues create learn-mcp-step-14-order-imports
npx wrangler queues create learn-mcp-step-14-order-imports-dlq
```

Paste the resource IDs returned by Cloudflare into `wrangler.jsonc`. The Workflow binding is `SALES_REPORT`, class `SalesReportWorkflow`, with the instance prefix `learn-mcp-step-14-sales-report`. Wrangler provisions the declared Workflow when the Worker is deployed.

## Neon resources

Create a new Neon branch named `step-14` from Step 13's branch. Configure independent shared and enterprise Hyperdrive bindings for that branch. Keep Hyperdrive query caching disabled.

Create `.migration.env` from `.migration.env.example` and put the Neon admin connection string there. Run `npm run db:migrate` to apply the committed migrations. Do not put the admin URL in `.dev.vars` or Worker secrets. Wrangler injects `.dev.vars` into the Worker runtime.

Create the Step 14 D1 auth schema using the package's Better Auth schema-generation command, then apply D1 migrations locally and remotely. Set `BETTER_AUTH_SECRET` through `wrangler secret put`; configure final auth and MCP resource URLs only after the deployed hostname is known.

## Tasks behavior

The Worker advertises `io.modelcontextprotocol/tasks` via `server/discover`. For each request, it checks the client's declared extension capability; clients without Tasks receive the existing synchronous-tool fallback behavior.

The task ID equals the durable sales-report Workflow ID. The Worker implements:
- `tasks/get`: status and the completed tool result
- `tasks/update`: same-user confirmation input for periods over one year
- `tasks/cancel`: same-user cancellation and Workflow termination

Every operation is scoped to both the selected company and the user who started the report. Unknown, cross-company and cross-user task IDs return the same not-found response. Task enumeration is not exposed.

Periods longer than one year pause in `input_required`. The same starter user must confirm via the task input response or the `confirm_report_period` fallback tool. The Workflow checks current D1 membership every five minutes for up to 24 hours and again after confirmation. It cancels if the starter has been removed. Publication requires a current company admin approval and an additional recheck of both starter membership and approver role.

## Local checks and host verification

Run `npm run typecheck`, `npm test`, and `npm run test:tasks`. Also verify with a 2026-07-28-compatible Tasks client and with a client that does not declare the Tasks extension. Confirm fallback tool behavior for the latter.

The Task Status MCP App is a separate host UI surface. Its build succeeding is not evidence that Claude or ChatGPT renders it; verify the actual connected hosts and capture the screenshots required by the submission.
