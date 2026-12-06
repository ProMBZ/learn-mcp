# GearStock Step 21 resource and migration setup

This capstone is a separate Worker and database. Never point it at Step 18, 19 or 20 resources, D1 databases, Hyperdrive configurations, Neon branches or OAuth secrets.

The repository now has a reproducible Better Auth schema generator, a Neon least-privilege role provisioner, and a Postgres RLS integration test. Generate and review the D1 migration before provisioning cloud resources. Do not deploy during this build-preparation phase.

## 1. Generate the Better Auth D1 schema

From this directory:

```powershell
npm install
Copy-Item .dev.vars.example .dev.vars
Copy-Item .migration.env.example .migration.env
npm run auth:migration:generate
npm run auth:migration:check
```

This runs the pinned Better Auth CLI against `auth.schema.config.ts`, generates the Drizzle SQLite schema, creates a migration and packages it as:

- `db/auth-schema.ts` — generated schema for review and future regeneration
- `migrations/0001_better_auth.sql` — the D1 migration consumed by Wrangler

The CLI configuration imports the same plugin factory used by the Worker, so core auth, organizations, JWT and MCP OAuth tables are generated from the real runtime plugin composition. Its CIMD fetcher is a network-disabled stub; only the deployed Worker uses the hardened Cloudflare socket transport. The initial `npm install` also creates a `package-lock.json` for the new pinned and semver-ranged dependencies.

**Review the generated SQL before applying it.** Confirm it includes Better Auth's user/session/account/verification tables, organization/member/invitation tables, JWT signing-key storage and the OAuth tables required by the MCP plugin. Commit `package-lock.json`, `db/auth-schema.ts` and `migrations/0001_better_auth.sql`; never commit `.dev.vars` or `.migration.env`. The packaging script is repeatable: it accepts an existing migration only when the newly generated SQL is byte-for-byte identical. If the schema changes, it refuses to overwrite the committed migration; review the difference and create a new numbered D1 migration instead.

The checked-in `migrations/0002_security.sql` adds the Step 21 one-time action confirmations and tool audit records. Wrangler applies the D1 migrations in filename order.

## 2. Apply D1 migrations (development only)

After a real development D1 database has been created and its ID added to the top-level `AUTH_DB` binding in `wrangler.jsonc`, apply locally first:

```powershell
npx wrangler d1 migrations apply AUTH_DB --local
```

Then apply to the development database only:

```powershell
npx wrangler d1 migrations apply AUTH_DB --remote
```

The staging and production bindings intentionally remain placeholders until the deployment phase. Before every remote command, verify the target database name and environment in `wrangler.jsonc`.

## 3. Provision the development Neon runtime role

Create a dedicated Neon project or branch for Step 21 development, separate from every earlier step. In `.migration.env`, set `NEON_ADMIN_DATABASE_URL_DEV` to the branch's owner/admin connection string and set `GEARSTOCK_APP_PASSWORD_DEV` to a unique random alphanumeric secret of at least 32 characters.

Run:

```powershell
npm run db:provision-role:dev
```

The script creates or resets `gearstock_app` with `NOSUPERUSER`, `NOBYPASSRLS`, `NOCREATEDB`, `NOCREATEROLE`, `NOINHERIT` and `NOREPLICATION`. It grants only database CONNECT and public-schema USAGE. It refuses role memberships and table ownership. The inventory migration grants the required table privileges.

Set `NEON_APP_DATABASE_URL_DEV` in `.migration.env` to the same branch, using the `gearstock_app` username and the password you just set. Never use the admin URL for application traffic or the tenant-isolation test.

Apply the business schema:

```powershell
npm run db:migrate:dev
```

The migration runner verifies that the runtime role is least-privilege and not a table owner before applying SQL. It uses a per-environment advisory lock and records each migration in `public.schema_migrations`.

## 4. Run the actual PostgreSQL RLS integration test

```powershell
npm run test:tenant
```

The test connects as `gearstock_app`, not as the Neon owner. It checks role attributes and memberships, confirms RLS and FORCE RLS on all ten inventory tables and all three tenant-scoped billing tables, verifies tenant policy expressions, creates synthetic Tenant A and Tenant B rows in one transaction, and verifies cross-tenant reads, updates, deletes and inserts are blocked. It also verifies the runtime role cannot directly read the global Stripe routing directory and that the narrowly granted SECURITY DEFINER lookup works, then checks that requests without tenant context see no inventory or billing rows. All synthetic rows are rolled back.

Use a dedicated disposable development branch for this test. Do not point it at a customer's database.

The Step 21 GitHub Actions workflow runs the same database role, migrations and RLS integration test against a disposable PostgreSQL service. This is a reproducible database-engine test; the separate Neon test is still required before a live pilot.

## 5. Seed two synthetic demo shops after authentication exists

Create two separate development test users through the GearStock sign-up flow. Each new user receives a separate organization. Do not manually insert Better Auth organization records.

Read the organization IDs from the development D1 database:

```powershell
npx wrangler d1 execute gearstock-auth-step-21 --remote --command "SELECT id, name, slug FROM organization ORDER BY created_at DESC LIMIT 10"
```

Put two distinct organization IDs into `GEARSTOCK_DEMO_ORG_A_ID` and `GEARSTOCK_DEMO_ORG_B_ID` in the ignored `.migration.env`. Then run:

```powershell
npm run db:seed-demo
npm run test:demo-seed
```

The seed script uses the non-owner runtime database URL and transaction-scoped tenant context. It creates synthetic suppliers, parts, balances, supplier offers and opening ledger entries for each organization. It is idempotent and never sends orders or contacts a supplier. The follow-up check verifies both tenants have the expected demo records, that re-seeding does not duplicate movement rows, and that neither tenant can see the other's distinct SKUs. The seeded records are demonstration data, not evidence of customer validation.

## 6. Stripe test-mode products and Customer Portal (build preparation)

Stripe is optional for the inventory workflow but is now implemented as a selected capstone extra. The code rejects live-mode secret keys. Do not switch on live mode for the hackathon.

1. Open the [Stripe test-mode Product catalogue](https://dashboard.stripe.com/test/products). Create two products:
   - **GearStock Pro** — recurring monthly Price.
   - **GearStock Team** — recurring monthly Price.
2. Set the prices deliberately. The current commercial hypothesis is US$99 per shop/month for an initial pilot, but Pro/Team price amounts are not customer-validated. Confirm the price before creating the Price objects. Do not assume the Team amount.
3. Copy each recurring Price ID (starts with `price_`) into the matching `STRIPE_PRICE_PRO` and `STRIPE_PRICE_TEAM` variables in the development section of `wrangler.jsonc`. Use separate Price IDs in test and live environments; this build intentionally uses test Price IDs.
4. Open [Stripe test API keys](https://dashboard.stripe.com/test/apikeys). Reveal the **test secret key** (starts with `sk_test_`) and set it only in the ignored local `.dev.vars` file as `STRIPE_SECRET_KEY`. Never paste this key into GitHub, source code, screenshots or chat.
5. In Stripe Dashboard, stay in test mode and open **Settings → Billing → Customer portal**. Enable a portal configuration that permits payment-method updates and subscription cancellation (prefer cancellation at period end for a pilot). Save it. The application creates Customer Portal sessions for the authenticated company's existing Stripe customer.
6. After the development Worker is deployed, create a test-mode webhook endpoint targeting `https://YOUR-STEP-21-WORKER/stripe/webhook`. Subscribe to:
   - `checkout.session.completed`
   - `checkout.session.async_payment_succeeded`
   - `checkout.session.async_payment_failed`
   - `checkout.session.expired`
   - `customer.subscription.created`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
   - `customer.subscription.paused`
   - `customer.subscription.resumed`
   - `invoice.payment_failed`
   - `invoice.payment_succeeded`
   - `invoice.paid`
7. Copy the endpoint's signing secret (starts with `whsec_`) to the ignored local `.dev.vars` as `STRIPE_WEBHOOK_SECRET`. Do not share the value. For deployment, configure it as a Cloudflare Worker secret; use a different secret for each environment.

Local `.dev.vars` must contain only local development secrets. Example keys (replace locally; never commit the real file):

```dotenv
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
```

Set `STRIPE_PRICE_PRO`, `STRIPE_PRICE_TEAM` and `DISTRIBUTION_MODE=private` in the local Wrangler vars/config. The test-mode Stripe account, Products, Prices, portal configuration, secrets and endpoint are external prerequisites; CI deliberately uses no Stripe account and does not claim a real checkout has been tested.

## 7. Staging and production resources (deployment phase)

Do not create these until the development schema, RLS test and app-level build are accepted. When the deployment phase starts, provision a separate D1 database and Neon branch for each environment. A different Hyperdrive configuration must point to each branch using that environment's `gearstock_app` runtime credentials. Query caching must remain disabled for mutable inventory data.

D1 creation commands:

```powershell
npx wrangler d1 create gearstock-auth-step-21
npx wrangler d1 create gearstock-auth-step-21-staging
npx wrangler d1 create gearstock-auth-step-21-production
```

Create Hyperdrive configurations in Cloudflare Dashboard → Workers & Pages → Hyperdrive. Add the returned IDs to the matching `HYPERDRIVE_SHARED` bindings in `wrangler.jsonc`. Add each D1 database ID to its matching `AUTH_DB` binding. Never reuse resource IDs between environments.

Provider dashboards:

- Cloudflare: https://dash.cloudflare.com/ — Workers & Pages, D1 and Hyperdrive
- Neon: https://console.neon.tech/ — create isolated projects/branches, copy owner and runtime connection strings
- Better Auth CLI reference: https://better-auth.com/docs/concepts/cli

## 8. Configure endpoint URLs and secrets (deployment phase)

Update the three environment URL values in `wrangler.jsonc` only after the Worker names/domains are decided. Dev, staging and production MCP resource origins must be distinct.

Use different random secrets per environment. Keep development values in ignored `.dev.vars`; set remote values through Wrangler:

```powershell
npx wrangler secret put BETTER_AUTH_SECRET
npx wrangler secret put REQUEST_STATE_HMAC_SECRET
npx wrangler secret put BETTER_AUTH_SECRET --env staging
npx wrangler secret put REQUEST_STATE_HMAC_SECRET --env staging
npx wrangler secret put BETTER_AUTH_SECRET --env production
npx wrangler secret put REQUEST_STATE_HMAC_SECRET --env production
```

Never commit secret values, connection strings, tokens or `.dev.vars`/ `.migration.env`.

## 9. Pre-deployment verification

```powershell
npm run auth:migration:check
npm run environments:check
npm run architecture:check
npm run architecture:self-test
npm run inventory:check
npm run evals:check
npm run typecheck
npm test
```

After actual resource IDs and endpoint URLs have been entered:

```powershell
npm run environments:check -- --require-provisioned
```

The checker catches placeholders and duplicate IDs; it cannot prove that an ID points to the intended Cloudflare or Neon resource. Compare every ID against both provider dashboards before deploying.
