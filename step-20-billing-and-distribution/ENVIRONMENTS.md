# Step 18 environment model

| Environment | Command | Worker name | Initial public host |
|---|---|---|---|
| Dev | `wrangler deploy` | `learn-mcp-step-18` | `learn-mcp-step-18.workers.dev` |
| Staging | `wrangler deploy --env staging` | `learn-mcp-step-18-staging` | `learn-mcp-step-18-staging.workers.dev` |
| Production | `wrangler deploy --env production` | `learn-mcp-step-18-production` | `learn-mcp-step-18-production.workers.dev` |

The Wrangler top-level config is dev. Named environments deploy separate Workers. Wrangler does not inherit `vars` or bindings into named environments, so each environment repeats D1, KV, Hyperdrive, AI, Durable Object, Queue, Workflow and observability configuration. Durable Object bindings and migration history are repeated too.

## Data separation

Each environment has its own D1 auth database, Settings KV namespace, two Hyperdrive configs, Neon branch, Durable Object namespaces, four Queues and Sales Report Workflow. Do not copy production rows into staging or dev.

The same Durable Object migration tags are declared under each environment because the namespaces are distinct. Treat schema changes as forward-compatible. A Worker version rollback does not rewind D1, Neon, KV, Durable Object storage or Queue messages.

## Secrets and migration URLs

`BETTER_AUTH_SECRET` and `REQUEST_STATE_HMAC_SECRET` are Worker secrets set separately per environment. Local dev uses ignored `.dev.vars`. CI deploy tokens and eval credentials are GitHub environment secrets.

The Neon admin URLs exist only in ignored `.migration.env` and are used by `db/migrate.ts`; the Worker itself connects through Hyperdrive. Never put the admin URL in `.dev.vars` or Wrangler vars.

## Promotion path

1. Every push and pull request runs the tests, architecture guard and eval-case schema check.
2. A push to `main` deploys staging.
3. Staging runs the 30 read-only tool-choice evals through the Claude API. One failed case blocks promotion.
4. The production deployment waits on GitHub's protected `production` environment.
5. After approval, the workflow deploys production and smoke-tests the health endpoint.

This repository change creates the pipeline configuration; no environment, secret, approval rule or deployment is claimed as provisioned.
