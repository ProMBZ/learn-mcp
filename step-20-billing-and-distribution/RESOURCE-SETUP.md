# Step 18 environment and resource setup

Step 18 deploys one codebase to three isolated Workers. The top-level Wrangler config is **dev**; named Wrangler environments deploy separate Workers named `learn-mcp-step-18-staging` and `learn-mcp-step-18-production`.

Do not point two environments at the same D1, KV, Hyperdrive, Neon branch, Queue, Durable Object namespace or Workflow. Each environment is intentionally independent.

## 1. Create Cloudflare resources

Create the resources in the same Cloudflare account. Names below match `wrangler.jsonc`.

### Dev
```powershell
npx wrangler d1 create gearstock-auth-step-18
npx wrangler kv namespace create gearstock-settings-step-18
npx wrangler queues create learn-mcp-step-18-order-imports
npx wrangler queues create learn-mcp-step-18-order-imports-dlq
npx wrangler queues create learn-mcp-step-18-events-dispatch
npx wrangler queues create learn-mcp-step-18-events-dlq
```

### Staging
```powershell
npx wrangler d1 create gearstock-auth-step-18-staging
npx wrangler kv namespace create gearstock-settings-step-18-staging
npx wrangler queues create learn-mcp-step-18-staging-order-imports
npx wrangler queues create learn-mcp-step-18-staging-order-imports-dlq
npx wrangler queues create learn-mcp-step-18-staging-events-dispatch
npx wrangler queues create learn-mcp-step-18-staging-events-dlq
```

### Production
```powershell
npx wrangler d1 create gearstock-auth-step-18-production
npx wrangler kv namespace create gearstock-settings-step-18-production
npx wrangler queues create learn-mcp-step-18-production-order-imports
npx wrangler queues create learn-mcp-step-18-production-order-imports-dlq
npx wrangler queues create learn-mcp-step-18-production-events-dispatch
npx wrangler queues create learn-mcp-step-18-production-events-dlq
```

Paste each returned D1 and KV ID into the matching Wrangler block. Top-level IDs are dev; `env.staging` IDs are staging; `env.production` IDs are production.

### Hyperdrive, Neon, Durable Objects and Workflows

Create separate Neon branches `step-18-dev`, `step-18-staging` and `step-18-production`. Create shared and enterprise Hyperdrive configurations for each branch, with query caching disabled, then paste the six IDs into their matching blocks in `wrangler.jsonc`.

Use the Cloudflare dashboard to create Hyperdrive configs. The Worker must reach Neon only through Hyperdrive; only the local migration script reads Neon admin URLs.

The Worker has two Durable Object classes: `UserState` and `CompanyEvents`. Their migration history is repeated under dev, staging and production because Wrangler bindings and migrations are not inherited into named environments. Each environment also has its own `SALES_REPORT` Workflow and Queue bindings.

## 2. Generate and apply D1 migrations

```powershell
npm install
npx auth generate
npx wrangler d1 migrations apply AUTH_DB --local
npx wrangler d1 migrations apply AUTH_DB --remote
npx wrangler d1 migrations apply AUTH_DB --remote --env staging
npx wrangler d1 migrations apply AUTH_DB --remote --env production
```

Run remote migrations only after checking that the selected Wrangler environment points at the right D1 database.

## 3. Apply Neon migrations

Create `.migration.env` from `.migration.env.example` and add each Neon branch's admin connection URL. This file is ignored by Git.

```powershell
npm run db:migrate:dev
npm run db:migrate:staging
npm run db:migrate:production
```

The migration script requires an explicit environment-specific variable. It will not silently fall back to another branch.

## 4. Configure secrets

Generate a different Better Auth secret and request-state HMAC secret for each environment. Local dev values go in ignored `.dev.vars`. Staging and production values go through Wrangler secrets:

```powershell
npx wrangler secret put BETTER_AUTH_SECRET
npx wrangler secret put REQUEST_STATE_HMAC_SECRET
npx wrangler secret put BETTER_AUTH_SECRET --env staging
npx wrangler secret put REQUEST_STATE_HMAC_SECRET --env staging
npx wrangler secret put BETTER_AUTH_SECRET --env production
npx wrangler secret put REQUEST_STATE_HMAC_SECRET --env production
```

Paste newly generated values at each prompt. Never store secrets in `wrangler.jsonc` or commit them. Rotating the request-state HMAC secret invalidates outstanding confirmations in that environment.

## 5. Deploy and add custom domains

First deploy the default dev Worker, then staging and production after all their resources and secrets are ready:

```powershell
npm run deploy:dev
npm run deploy:staging
npm run deploy:production
```

The initial `.workers.dev` hostnames in the config are placeholders for your real public endpoints. After deploying, attach a different custom domain to each Worker in Cloudflare Dashboard → Workers & Pages → Worker → Settings → Domains & Routes → Add Custom Domain. For example, use `dev.mcp.yourdomain.com`, `staging.mcp.yourdomain.com` and `mcp.yourdomain.com`.

Update that environment's `AUTH_BASE_URL`, `MCP_RESOURCE` and `PUBLIC_BASE_URL` values in `wrangler.jsonc` to the final host, then redeploy it. `MCP_RESOURCE` must be the full `https://<host>/mcp` URL. Do not point two environments at the same host.

## 6. Configure GitHub environments

In GitHub repository Settings → Environments, create `staging` and `production`.

Add these secrets to **both** environments:
- `CLOUDFLARE_API_TOKEN`: a least-privilege token for this Cloudflare account
- `CLOUDFLARE_ACCOUNT_ID`: the account ID

Add these **staging-only** secrets/variables:
- `MCP_STAGING_URL`: staging `/mcp` endpoint
- `MCP_STAGING_TOKEN`: short-lived read-only token for a synthetic test tenant, with only `mcp:read`
- `ANTHROPIC_API_KEY`: CI-only Anthropic key
- `ANTHROPIC_MODEL`: currently available Claude model ID (as a GitHub environment variable)

Add this **production-only** secret:
- `MCP_PRODUCTION_URL`: production `/mcp` endpoint

Configure the GitHub `production` environment to require at least one reviewer. The workflow waits at that environment gate after staging deployment and evals pass. The reviewer rule must be configured in GitHub Settings; a YAML environment reference alone does not create an approval rule.

The workflow runs the checks on pushes and pull requests. Only pushes to `main` deploy staging, run the 30-case tool-choice eval and request production approval.

## 7. Verify isolation and tests

```powershell
npm run environments:check
npm run architecture:check
npm run architecture:self-test
npm run evals:check
npm run typecheck
npm test
```

The config check proves that the names and IDs are distinct in the committed config. It cannot prove that a pasted ID points to the intended real Cloudflare or Neon resource; compare every binding with the Cloudflare and Neon dashboards before go-live.

See `CLIENT-TEST-PLAN.md` for the manual test plan and `RELEASE-RUNBOOK.md` for staging promotion, gradual releases and rollback.
