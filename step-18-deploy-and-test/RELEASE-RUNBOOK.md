# Step 18 release and rollback runbook

## Before staging
- [ ] Review the diff and confirm it targets Step 18 only.
- [ ] Run environment, architecture, eval-schema, typecheck and Vitest checks.
- [ ] Confirm staging points at its own D1, KV, Hyperdrive, Neon branch, Durable Objects, Queues and Workflow.
- [ ] Confirm staging OAuth resource, Worker secrets and synthetic test data.
- [ ] Confirm the eval token is short-lived and read-only.

## Staging
A push to `main` runs CI, deploys staging and runs the 30-case read-only tool-choice eval. The JSON result is uploaded as the `step-18-staging-evals` GitHub Actions artifact. Any failed test, architecture check or eval blocks production.

Before approving production, run `CLIENT-TEST-PLAN.md` in all three clients and review staging logs and traces. Green CI is not a replacement for client verification.

## Production approval and smoke check
The production job waits on GitHub's `production` environment. A required reviewer checks the staging results, client matrix, migration compatibility and release commit before approving.

After deployment, verify the root health endpoint returns `status=ok` and `step=18`, connect with a synthetic production user, run one read-only tool and one declined confirmation, and inspect errors, CPU, latency, tool outcomes, Queue retries, Workflow state and webhook failures. Record deployment/version ID and smoke output in `NOTES.md`.

## Gradual release
For higher-risk changes, use Cloudflare Worker versions and gradual deployments: route a small percentage of requests to the candidate, inspect errors/traces, then increase traffic when healthy. Do not roll out an incompatible database schema gradually. Use expand/migrate/contract: add a backward-compatible schema, deploy compatible code, migrate data and remove obsolete schema only in a later release.

## Rollback
1. Open Cloudflare Dashboard → Workers & Pages → `learn-mcp-step-18-production` → Deployments.
2. Record the active and last-known-good version IDs.
3. Roll back in the dashboard or run:

   ```powershell
   npx wrangler rollback VERSION_ID --env production
   ```

4. Re-run the health endpoint and read-only smoke test.
5. Inspect work already queued or running; do not blindly replay it.
6. Record cause, version and result in `NOTES.md`.

A Worker rollback creates a new deployment of the chosen Worker version. It does not roll back D1, Neon, KV, Durable Object storage or Queue contents. Rollback can be blocked if bindings/resources were deleted or a Durable Object lifecycle migration changed. Keep schema changes backward-compatible and do not delete previous resources during routine deploys.

## Observability after release
Use Cloudflare Dashboard → Worker → Observability:
- Logs: filter `gearstock.mcp_tool.completed`, then group by tool/outcome/duration.
- Traces: inspect MCP tool, Neon transaction, Queue, Workflow and Durable Object spans.
- Metrics: inspect request volume, errors, CPU and duration.
- D1 audit: correlate tool name, user/company ID, timestamp and outcome; raw arguments and secrets are intentionally absent.

Queue and Workflow execution happens in separate invocations. Correlate with request, event, import and run IDs; automatic cross-invocation trace parentage is not assumed.

## References
- https://developers.cloudflare.com/workers/wrangler/environments/
- https://developers.cloudflare.com/durable-objects/reference/environments/
- https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/
- https://developers.cloudflare.com/workers/versions-and-deployments/
- https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/
