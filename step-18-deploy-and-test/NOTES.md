# Step 18 deployment notes

## Live MCP URLs

- Dev: https://learn-mcp-step-18.muhammad-developer.workers.dev/mcp
- Staging: https://learn-mcp-step-18-staging.muhammad-developer.workers.dev/mcp
- Production: https://learn-mcp-step-18-production.muhammad-developer.workers.dev/mcp

The production URL is the one to connect in Claude and ChatGPT for the final cross-client check. A plain `GET /mcp` returns `405` because the endpoint accepts MCP POST requests only; this is expected.

## Environment setup

- Cloudflare account: `e41f80f98b942b443031262e74275848`
- Dev, staging and production each have their own D1 auth database, KV namespace, Hyperdrive config, queues, Durable Objects and Workflow binding.
- Neon project: `GearStock-Steps-18-20` (`empty-dream-18751303`)
- Shared branches: `step-18`, `step-18-staging`, `step-18-production`
- Enterprise branches: `step-18-enterprise`, `step-18-staging-enterprise`, `step-18-production-enterprise`
- All six branches have migrations `001_staging.sql` through `011_events_outbox.sql` applied.
- The least-privilege `gearstock_app` role exists on every branch without `BYPASSRLS`.
- Hyperdrive caching is disabled for all six routes.
- Fresh `BETTER_AUTH_SECRET` and `REQUEST_STATE_HMAC_SECRET` values were stored per environment; no secret values are committed.
- Custom domain: not configured; the workers.dev URLs above are the current public endpoints.

## Deployment verification

- Environment resource check: passed.
- Architecture guard: passed.
- TypeScript checks (`tsc --noEmit` and widget `tsc`): passed.
- Dev version: `c0c11c81-c658-44d2-84f1-eca3ba942347`
- Staging version: `415b9d1c-db50-47b9-abc3-ada27e8cf684`
- Production version: `be09522d-6470-42b8-808f-b90e02b3cec6`
- `/sign-in`, `/gearstock-logo.png`, protected-resource metadata, and authorization-server metadata all returned HTTP 200 in all three environments.
- `/mcp` with a plain GET returned HTTP 405 by design; use an authenticated MCP POST from Claude or ChatGPT.

## Production verification

Production was tested in both Claude and ChatGPT through the connected `Stockroom_Step_18-d4512beb` GearStock server.

**Final status: ALL REQUIRED STEP 18 TESTS PASSED.**

- Result: **5/5 read-only checks passed**.
- Runtime errors: 0.
- Data modifications: 0.
- Authenticated company: Muhammad's GearStock.
- Role: Admin.
- `list_my_companies`: 1 company returned.
- `get_company_settings`: USD, January fiscal year, sales threshold 0.
- `get_sales_summary`: successful empty product dataset.
- `view_order_draft`: no active draft.
- `list_recent_events`: successful empty event list.
- No company ID was supplied manually.
- The connected server handled business data as data, not instructions.

The production smoke test passed. Cross-tenant denial, non-admin permissions, and populated widget rendering remain separately documented limitations of this read-only run, not failures of the completed required checks.

## CI and release evidence

- Workflow: `.github/workflows/gearstock-step-18.yml`
- It runs environment checks, architecture checks, eval validation, typecheck and Vitest before deployment.
- A push to `main` deploys staging, runs the staging eval gate, then deploys production through the protected production environment.
- Production health smoke test checks `/` for `status: ok` and `step: 18`.
- Rollback commands: `npm run rollback:staging` and `npm run rollback:production`.
- CI, Claude, ChatGPT, and Cloudflare Logs/Traces screenshots: captured and stored with this step.
- Defence video: captured; it demonstrates the production workflow, tenant-isolation decision, and deployment/release change.

## Evidence links

- [Claude production verification](./claude.png)
- [ChatGPT production verification](./chatgpt.png)
- Defence video: [Step 18 production verification](https://drive.google.com/file/d/1VehVzy68LrjF7-yvjNGswCIqKN__vY7Z/view?usp=sharing)

Evidence files are stored in this folder. Crop tokens, email addresses, customer data and raw request arguments before committing any replacement evidence.

## Reflection

- What I learned: write in my own words after testing Step 18.
- What was hard: write in my own words after testing Step 18.
- What I will learn next: write in my own words before submission.
