# GearStock Step 21 resource setup

This is a separate product Worker. Do not point it at Step 18, 19 or 20 resources, D1 databases, Hyperdrive configurations, Neon branches or OAuth secrets.

## 1. Provision three isolated environments

Use one Cloudflare account. Create a different D1 database and Hyperdrive configuration for each environment. Create three distinct Neon branches (or projects if branch isolation is not sufficient for your contract).

### Dev
```powershell
npx wrangler d1 create gearstock-auth-step-21
```

### Staging
```powershell
npx wrangler d1 create gearstock-auth-step-21-staging
```

### Production
```powershell
npx wrangler d1 create gearstock-auth-step-21-production
```

Create three Hyperdrive configs in Cloudflare Dashboard → Workers & Pages → Hyperdrive. Each must connect to its own Neon branch, use runtime application credentials, and have query caching disabled for mutable inventory data. Put the IDs into the matching HYPERDRIVE_SHARED entries in wrangler.jsonc.

Create Neon branches such as gearstock-step-21-dev, gearstock-step-21-staging, and gearstock-step-21-production. Keep admin connection URLs outside the repository in .migration.env.

## 2. Generate Better Auth D1 migrations

```powershell
Copy-Item .dev.vars.example .dev.vars
Copy-Item .migration.env.example .migration.env
npx auth generate
```

Review generated SQL and save it as the first D1 migration under migrations/. Confirm it includes Better Auth user/session/account/verification tables and the organization/member/invitation tables used by this project. The checked-in migrations/0002_security.sql adds one-time action confirmations and tool audit records.

Apply locally before remote:

```powershell
npx wrangler d1 migrations apply AUTH_DB --local
npx wrangler d1 migrations apply AUTH_DB --remote
npx wrangler d1 migrations apply AUTH_DB --remote --env staging
npx wrangler d1 migrations apply AUTH_DB --remote --env production
```

Check the selected database name before every remote migration. Never run a production migration against the dev database.

## 3. Create the Postgres runtime role

On each Neon branch, use an admin connection to create a dedicated runtime role. It must not own the business tables and must not have BYPASSRLS.

```sql
CREATE ROLE gearstock_app LOGIN PASSWORD 'REPLACE_WITH_A_UNIQUE_SECRET';
GRANT CONNECT ON DATABASE neondb TO gearstock_app;
GRANT USAGE ON SCHEMA public TO gearstock_app;
```

Use different credentials per environment. Set the matching password in that environment's Hyperdrive connection. The inventory migration grants table privileges to this role.

## 4. Apply Neon migrations

Set these variables in the ignored .migration.env file: NEON_ADMIN_DATABASE_URL_DEV, NEON_ADMIN_DATABASE_URL_STAGING and NEON_ADMIN_DATABASE_URL_PRODUCTION.

```powershell
npm run db:migrate:dev
npm run db:migrate:staging
npm run db:migrate:production
```

The script requires an explicit environment variable and does not reuse a shared default URL.

## 5. Configure environment URLs and secrets

Replace the Worker names' placeholder URLs and binding IDs in wrangler.jsonc. The dev, staging and production MCP origins must be different.

Create independent Better Auth and request-state HMAC secrets for every environment. Keep dev values in ignored .dev.vars; set deployed values through Wrangler secrets:

```powershell
npx wrangler secret put BETTER_AUTH_SECRET
npx wrangler secret put REQUEST_STATE_HMAC_SECRET
npx wrangler secret put BETTER_AUTH_SECRET --env staging
npx wrangler secret put REQUEST_STATE_HMAC_SECRET --env staging
npx wrangler secret put BETTER_AUTH_SECRET --env production
npx wrangler secret put REQUEST_STATE_HMAC_SECRET --env production
```

Never reuse one secret across environments or commit secret values.

## 6. Verify before deploy

```powershell
npm run environments:check
npm run architecture:check
npm run architecture:self-test
npm run inventory:check
npm run evals:check
npm run typecheck
npm test
```

For deployed resources, use npm run environments:check -- --require-provisioned.

The checker can detect placeholders and duplicate IDs; it cannot prove that a real ID points to the intended Cloudflare or Neon resource. Compare every ID manually in both provider dashboards.
