# Step 15 resource setup

Step 15 is a separate deployment with its own D1, Neon branch, Hyperdrive, KV, Durable Object namespace, Queues and Worker.

## Cloudflare resources

Create a D1 database and a new Settings KV namespace using the names in `wrangler.jsonc`. Create the two order import queues, the Events dispatch queue and its dead-letter queue:

```powershell
npx wrangler d1 create gearstock-auth-step-15
npx wrangler kv namespace create gearstock-settings-step-15
npx wrangler queues create learn-mcp-step-15-order-imports
npx wrangler queues create learn-mcp-step-15-order-imports-dlq
npx wrangler queues create learn-mcp-step-15-events-dispatch
npx wrangler queues create learn-mcp-step-15-events-dlq
```

Paste the returned D1 and KV IDs into `wrangler.jsonc`. The `CompanyEvents` Durable Object is added in migration tag `v2`; keep the earlier `UserState` class migration. The `EVENTS_DISPATCH` Queue is produced by the scheduled outbox sweep and consumed by this Worker.

## Neon resources

Create a separate Neon branch named `step-15` from Step 14's branch. Create shared and enterprise Hyperdrive configurations for that branch, with query caching disabled, and paste the IDs into `wrangler.jsonc`.

Create `.migration.env` from `.migration.env.example` and set `NEON_ADMIN_DATABASE_URL` to the disposable Step 15 branch's admin connection string. Run:

```powershell
npm install
npx auth generate
npx wrangler d1 migrations apply AUTH_DB --local
npx wrangler d1 migrations apply AUTH_DB --remote
npm run db:migrate
```

Do not put the Neon admin URL in `.dev.vars` or Worker secrets. Wrangler exposes `.dev.vars` entries to the Worker runtime. Set `BETTER_AUTH_SECRET` with `wrangler secret put` for deployment.

## Test the event loop

1. Deploy the Worker to obtain its final host, then set `AUTH_BASE_URL`, `MCP_RESOURCE` and `PUBLIC_BASE_URL`.
2. Set the company's sales threshold to a small test value with `update_company_settings`.
3. Create an order whose total crosses that threshold.
4. Call `list_recent_events` or `events/poll` to confirm both event records are visible.
5. For webhook delivery, use a public HTTPS receiver under your control. Generate a Standard Webhooks secret (`whsec_` plus base64-encoded random bytes) and subscribe. Confirm the `webhook-id`, timestamp and signature, and then test `events/unsubscribe`.
6. Repeat the same Queue wake-up in a test to confirm duplicate event IDs do not double-count monthly sales or duplicate the threshold event.

The worker intentionally does not advertise push delivery. Claude and ChatGPT extension support must be checked independently; core tools and `list_recent_events` remain available if a client does not support Events.
