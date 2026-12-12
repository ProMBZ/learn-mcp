# GearStock tenant isolation decision

## Decision

Use shared Neon tables with forced row-level security for the default tier. Use a separate Neon database and separate Hyperdrive binding for enterprise tenants that pay for or require a harder database boundary. Do not create a schema per tenant in this product.

## Options

| Model | Isolation | Cost | Migrations | Noisy neighbours | Best fit |
| --- | --- | --- | --- | --- | --- |
| Shared tables + forced RLS | Strong row policy, one database; every PK/FK carries org_id and every transaction sets app.tenant_id | Lowest | One migration set | Shared resources | Most independent shops |
| Schema per tenant | Schema namespace boundary, but shared database role and server | Medium | Apply migrations per schema; many schemas | Shared compute | Legacy separation needs |
| Database per tenant | Strongest database-level boundary, separate credentials and backups | Highest | Same versioned migration set applied to each database | Strongest separation | Enterprise or regulated customers |

The tenant ID is never read from tool input. It comes from the verified OAuth access token, and current membership and role are checked in D1 on every MCP request. A D1 registry selects shared or enterprise tier. The tier itself is not a permission: RLS remains enabled and forced in both databases.

## What carries tenant context

- Neon reads and writes: the request's TenantContext, one transaction, set_config('app.tenant_id', orgId, true).
- Hyperdrive: shared binding for the shared tier, dedicated binding for enterprise.
- Workers KV settings: org:<orgId>:settings via tenantKey().
- Durable Objects: tenantObjectName() includes the verified org ID.
- Queues, Workflows, Tasks and Events: TenantEnvelope { orgId, userId, requestId }; re-check membership when consuming.
- Logs: include orgId and requestId as structured fields, but never tokens or secrets.
- OAuth: org_id is a namespaced signed claim, not a tool argument.
- Member tools: query organizations and memberships using the verified user ID and selected company.

## Database isolation test

`test/data-matrix.ts` is the repeatable database-level check for this step. It requires two disposable Neon
branches, one shared-tier and one dedicated-tier, supplied through `NEON_TEST_SHARED_URL` and
`NEON_TEST_ENTERPRISE_URL`. Both URLs must use the non-owner `gearstock_app` role. The test creates two temporary
tenant fixtures inside a transaction, checks that each tenant can read only its own rows, attempts cross-tenant
updates and deletes, verifies a cross-tenant insert is rejected by PostgreSQL RLS, and rolls the transaction back.
It deliberately refuses placeholder or non-Neon URLs. The suite passed against the existing Step 7 shared and
dedicated branches using the non-owner `gearstock_app` role; all fixtures were rolled back and no persistent business
data was added.
