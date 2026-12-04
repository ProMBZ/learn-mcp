# Step 07 routing and setup

## Databases

Create two Neon databases or projects:
- Shared database: all shared-tier customers.
- Enterprise database: only tenants explicitly assigned the enterprise tier.

Apply the complete db/migrations directory to both databases in order. Seed demo data separately in the shared and dedicated database when you test both routes.

Create one Hyperdrive configuration for each database. Put the shared connection ID in HYPERDRIVE_SHARED and the enterprise connection ID in HYPERDRIVE_ENTERPRISE. Both connection strings must use gearstock_app, a non-owner role without BYPASSRLS.

## D1 registry and invitations

After generating and applying Better Auth's D1 schema, run:

```powershell
npx wrangler d1 execute AUTH_DB --remote --file=d1/tenant-routing.sql
npx wrangler d1 execute AUTH_DB --remote --file=d1/invitations.sql
```

No row in gearstock_tenant_tiers means shared tier. To switch a company to the dedicated database, insert/update its org ID (obtained from your admin console, not a tool argument):

```sql
INSERT INTO gearstock_tenant_tiers (org_id,tier) VALUES ('YOUR_ORG_ID','enterprise')
ON CONFLICT(org_id) DO UPDATE SET tier='enterprise',updated_at=datetime('now');
```

Apply these D1 SQL files to local D1 as well for local tests.

## KV settings cache

Create a separate KV namespace for this step and use its ID in wrangler.jsonc. Cache keys are company-prefixed and expire after 60 seconds. The database remains the source of truth.

## Manual invitation flow

An admin calls invite_member with the teammate's email and shares the returned one-time URL. GearStock does not send email. The invitee opens the link, signs in, verifies their email and accepts. Tokens are stored as SHA-256 hashes, expire in seven days and can be used once. The invite always grants the member role; it cannot make a caller an admin.
