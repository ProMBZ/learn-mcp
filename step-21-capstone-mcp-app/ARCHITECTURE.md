# Step 21 architecture

This document records the boundaries that make GearStock's inventory and purchasing app safe to extend.

```mermaid
flowchart LR
  Host[Claude or ChatGPT] --> OAuth[Better Auth OAuth]
  OAuth --> Worker[MCP Worker / createMcpHandler]
  Worker --> Tenant[Verified org, user and role]
  Tenant --> Tools[Tool handlers]
  Tools --> Domain[Inventory and purchasing services]
  Domain --> DB[Single tenant-scoped transaction helper]
  DB --> Neon[Neon through Hyperdrive]
  Neon --> RLS[FORCE RLS and app.tenant_id]
  Worker --> Apps[React MCP App resources]
  Worker --> Audit[Filtered audit and trace fields]
```

## Boundary rules

- OAuth is the only source of the selected organisation, user and role. Tool inputs never accept `orgId`, `companyId`, `tenantId` or a caller-supplied role.
- `src/server.ts` registers MCP tools and validates inputs. It does not open a database connection or set a tenant session variable.
- `src/inventory.ts` owns inventory and purchase-order business rules. It receives the verified tenant context and does not derive tenancy from request arguments.
- `src/db.ts` is the only application boundary that opens business-data transactions and sets `app.tenant_id` transaction-locally. The runtime role is not the table owner and must not have `BYPASSRLS`.
- Every business table carries `org_id`, and migrations enable and force row-level security with both `USING` and `WITH CHECK` policies.
- Consequential writes use the sealed, one-time confirmation path bound to the authenticated organisation, user, tool and exact argument hash.
- React widgets are presentation clients of MCP tools. They do not contain credentials, bypass authorization, or write directly to Neon.
- Stripe webhook handling verifies the signature, checks the stored company subscription routing and applies idempotent state transitions; event metadata is not treated as authorization.

## Change rule

When changing a boundary, update this document and the architecture guard first, then change the implementation in a separate reviewed change. The guard is `npm run architecture:check`.

## Known verification limits

The production Step 21 read-only and confirmation evaluations were completed in Claude and ChatGPT with the supplied evidence. A fresh live cross-company Neon run and a fresh staging manager/staff run were not independently executed during this audit; they remain release gates in `NOTES.md`.
