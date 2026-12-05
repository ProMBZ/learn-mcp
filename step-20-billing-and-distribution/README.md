# GearStock Step 20 — billing and distribution

This is the isolated Step 20 Worker, built from Step 19 with company billing, plan enforcement, usage metering and distribution controls.

## Implemented

- Free, Pro and Team plan catalogue with monthly tool-call allowances.
- A company-scoped Durable Object that serializes quota updates, deduplicates invocation IDs and prevents concurrent calls from exceeding the allowance.
- Stripe Checkout in test mode only. Live-mode API keys are explicitly rejected.
- Signed Stripe webhook processing for checkout, subscription updates/cancellation and invoice payment changes.
- Tenant-scoped billing tables protected by forced Postgres row-level security.
- A narrow server-side directory that maps a Stripe Checkout session or customer to its existing company. Stripe metadata is never trusted to choose a tenant.
- Billing status and usage MCP tool with an MCP App resource.
- Public/private distribution mode. Public mode does not expose an in-chat Checkout tool.
- Billing plan checks in MCP tool execution, queued imports and sales-report Workflows.

## Local setup

1. Copy `.dev.vars.example` to `.dev.vars` and fill only the local Better Auth/HMAC values and Stripe test-mode credentials.
2. Provision the Step 20 D1, KV, Hyperdrive, Queues, Workflows, Durable Objects and dedicated Neon branch. Follow `RESOURCE-SETUP.md`.
3. Apply migrations through `db/migrate.ts`, including `db/migrations/012_billing.sql`.
4. Create two recurring test prices in Stripe and set `STRIPE_PRICE_PRO` and `STRIPE_PRICE_TEAM` in each Worker environment.
5. Keep `DISTRIBUTION_MODE=private` for a private deployment. Set it to `public` only when using an external billing portal.
6. Configure the test-mode webhook endpoint according to `DISTRIBUTION.md`.

## Local verification

```powershell
npm install
npm run environments:check
npm run architecture:check
npm run architecture:self-test
npm run evals:check
npm run evals:dashboard:check
npm run billing:check
npm run typecheck
npm test
```

These are local package checks. They do not provision Stripe products, apply a remote Neon migration, verify a deployed webhook, or prove Claude/ChatGPT client behavior.

## Security boundaries

All tenant identity comes from the authenticated MCP context. Do not add caller-supplied company IDs to tools. Do not paste Stripe secrets into source files or CI. Use only `sk_test_` keys and separate webhook signing secrets per environment. Production deployment remains blocked until isolated resource checks and Step 20 Stripe test-mode validation are complete.

## Release status

Implementation is not equivalent to a production launch. This step still requires isolated resource provisioning, Neon migration, real Stripe test webhook delivery, concurrent quota tests on a deployed staging Worker, client compatibility evidence, and public privacy/terms/support pages before external distribution.
