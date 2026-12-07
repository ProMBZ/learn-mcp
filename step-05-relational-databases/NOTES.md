Live MCP URL: pending deployment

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
- Read-only tools: describe_schema, answer_business_question, compare_designs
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

Files have been committed, but this step has not been installed, typechecked, tested against a database, deployed or connected to a client. Do not say the schema or migration has passed until it has been run on a fresh Neon branch.

| Check | Status |
| --- | --- |
| Code committed | Complete |
| Neon project/branch and connection string | Pending |
| Better Auth D1 schema | Reuse Step 04 setup |
| Migrations on fresh Neon branch | Pending |
| Demo rows copied to own company | Pending |
| npm install | Pending |
| npm run typecheck | Pending |
| npm test | Pending |
| DB queries in Claude | Pending |
| Claude and ChatGPT client verification | Pending |

## Cloudflare free-plan note

Some older step URLs may no longer respond because the Cloudflare free plan limits the account to 11 Workers. When newer Workers were deployed, older Workers were removed or replaced. Treat the live URL recorded in each current `NOTES.md` as authoritative; a missing older URL is an infrastructure-plan limitation, not a failed MCP implementation.

## Reflection

Complete in your own words after the migration walkthrough and client checks:

- What I learned:
- What was hard and how I got past it:
- What I will learn next on my own:
