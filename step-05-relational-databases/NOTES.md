Live MCP URL: https://learn-mcp-step-05.ai-coders.workers.dev/mcp

# Step 05: Relational Databases and Normal Forms with Neon

## Goal

Replace the notes store with a Neon-backed sales model normalized through 3NF, while keeping D1 exclusively for Better Auth.

## Implementation

- Worker: learn-mcp-step-05
- Business database: Neon Postgres using node-postgres (pg)
- Migration history: public.schema_migrations
- Staging schema: staging.flat_sales
- Normalized tables: customers, categories, products, orders, order_items
- Tenant key: org_id included in every composite primary and foreign key
- Read-only tools: who_am_i, describe_schema, answer_business_question, compare_designs
- SQL policy: ten named, parameterized queries; no arbitrary SQL from the model

## Setup

1. Create a Neon project and a branch for Step 05.
2. Put its connection string in the ignored .dev.vars file as NEON_DATABASE_URL.
3. Create and configure the D1 database and Better Auth schema as described in D1-SETUP.md.
4. Run npm install, npm run db:migrate, then find your GearStock org ID with the signed-in who_am_i tool from Step 04.
5. Copy the demo sales data to that company with npm run db:seed -- <org-id>.

## Local run

```powershell
npm install
npm run typecheck
npm test
npm run dev
```

The MCP endpoint is http://localhost:8787/mcp. Before starting the Worker, set the NEON_DATABASE_URL secret in .dev.vars.

## Migration commands

```powershell
npm run db:migrate
npm run db:seed -- <your-company-org-id>
```

The migration runner creates a history table, applies numbered SQL files in lexical order and records each successful migration in a transaction. The SQL is designed to run on an empty Neon branch.

## Verification status

The Step 05 Worker is deployed as `learn-mcp-step-05`. The configured Neon migration history already contains `001_staging.sql` and `002_normalize.sql`; the application role can read the normalized schema. The Worker exposes a verified `who_am_i` tool so the tenant ID can be obtained from OAuth before seeding demo data.

| Check | Status |
| --- | --- |
| Code and deployment configuration | Complete |
| Neon project/branch and connection string | Configured |
| Better Auth D1 schema | Reused and deployed |
| Migrations on configured Neon branch | Complete: 001 and 002 already applied |
| Better Auth D1 identifier reconciliation | Complete: migrations 0003 and 0004 applied remotely |
| Demo rows copied to own company | Complete for authenticated company |
| npm install | Complete |
| npm run typecheck | Complete |
| npm test | Blocked by installed Cloudflare Vitest runtime missing `cloudflare/test-internal` before tests load |
| Worker deployment | Complete: version `4fa0181e-4ba4-4681-8a85-7c755b96d5a6` |
| OAuth discovery after D1 repair | Passed: protected-resource and authorization-server metadata return 200 |
| Auth UI | Complete: visible account switch, password eye, five-character validation, hidden empty errors |
| `compare_designs` | Fixed `customer_city` column reference; tenant filter preserved |
| DB queries in Claude | Complete: schema, analytics and comparison tools called |
| Claude and ChatGPT client verification | Complete: 6/6 MCP calls passed in each client |

## Client evidence

- [Claude verification](./claude.png)
- [ChatGPT verification](./chatgpt.png)
- OAuth authentication returned the verified company `ARTC1JgbaPij4U42To9q07pblvcxdQnA` with role `admin`.
- `describe_schema`, `monthly_revenue`, `top_products`, `best_customers` and `compare_designs` completed without MCP errors.
- The client reports returned zero business rows and zero comparison anomalies. The tools executed successfully, but analytics output is therefore not yet evidence of populated live business data; the seeded tenant/database alignment can be revisited after submission.

## Cloudflare free-plan note

Some older step URLs may no longer respond because the Cloudflare free plan limits the account to 11 Workers. When newer Workers were deployed, older Workers were removed or replaced. Treat the live URL recorded in each current `NOTES.md` as authoritative; a missing older URL is an infrastructure-plan limitation, not a failed MCP implementation.

The older verification URL could not be relied on after Workers were replaced under the free-plan limit. Use the current URL at the top of this file for grading and screenshots.

## Reflection

Complete in your own words after the migration walkthrough and client checks:

- What I learned:
- What was hard and how I got past it:
- What I will learn next on my own:
