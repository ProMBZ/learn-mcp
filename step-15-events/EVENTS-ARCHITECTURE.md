# Step 15: Events implementation notes

This folder copies the preceding server as a separate Step 15 deployment. It adds the Events extension without replacing the Step 14 report Workflow or Tasks behavior.

# Step 15 Events architecture

## Decision: one Durable Object per company

Events are company-level, not user-level, records. A per-user Durable Object would force the publisher to discover every subscribed user when a company-wide threshold is crossed. This step therefore uses `CompanyEvents`, named `org:<orgId>`, to hold the selected company's webhook subscriptions, per-subscription cursor/retry state, deduplication markers and monthly running threshold state in one durable place.

The DO is reached only through the authenticated Worker and the internal Queue consumer. Its company identity is bound on first use and every request carries the tenant envelope. A webhook delivery also re-checks that the subscriber is still a member of that company.

## Event path

1. `create_order` writes the order, order lines, `business_events` row and `event_outbox` row in one Postgres transaction. A rollback leaves no event.
2. A one-minute scheduled outbox sweep reads each tenant's unqueued rows through its tenant-scoped database context, sends wake-up messages to `EVENTS_DISPATCH`, then marks those outbox rows queued. A send failure leaves them eligible for a later sweep.
3. The Queue consumer wakes the company's `CompanyEvents` Durable Object. Duplicate messages are ignored using the event ID.
4. Queue messages are wake-ups only. The company DO drains `business_events` in ascending `event_no` order using a persisted threshold cursor, so delivery order and duplicate Queue messages cannot change the sum. It adds each `order.created` total to its month state. On the first crossing of the configured threshold, it inserts a unique `monthly_threshold_notices` row plus `sales.threshold_reached` and its outbox row in one Postgres transaction.
5. The DO alarm reads the company's event log in sequence and sends matching webhook events. A per-subscription cursor advances only after success or a bounded, explicitly abandoned delivery. The HMAC signature follows Standard Webhooks. Redirects are not followed; callback URLs must use HTTPS on port 443 and resolve only to public IP addresses.
6. Polling reads the same Postgres event log directly. The event cursor is the event sequence number scoped by the tenant query.

The Queue does not call a webhook while `create_order` is running. Slow or unavailable callback hosts therefore cannot hold up an order creation. Poll remains available even if webhook delivery exhausts its retries.

## Delivery modes

The server advertises only `poll` and `webhook` for both event types. It does not advertise push: a durable, stateless Streamable HTTP handler is not a long-lived server stream, and pretending otherwise would be incorrect.

## Event payloads

- `order.created`: order ID, customer display name, total, currency, item count, reporting month and the threshold value in force when the order was created. It does not include email, phone or address.
- `sales.threshold_reached`: month, running sales total, configured threshold and currency. One threshold event is stored per company per month. The running threshold total starts with the first `order.created` event processed by this Step 15 event log; earlier orders created before Step 15 began emitting events are not backfilled into the DO accumulator.

## Example event-to-task flow

When `sales.threshold_reached` arrives, the assistant can explain that the monthly target has been crossed, call `start_sales_report` for that month, and let the Step 14 Tasks lifecycle handle generation and administrator approval. When the resulting report is ready, the existing Task Status MCP App can be shown. Events trigger attention; they do not themselves authorize a report or a write.

## Recovery and limits

- The event log is the durable source of truth. Outbox retries can cause duplicate Queue messages, but the company DO deduplicates by event ID.
- Webhook deliveries are at least once. `webhook-id` is stable for a subscription/event pair, and clients should deduplicate it. A 410/413 response is permanent; other failures retry up to five attempts or fifteen minutes, then the cursor advances and the event remains available through polling.
- Callback URL validation is repeated on delivery and fetch uses `redirect: "manual"`. This reduces SSRF exposure but does not replace an outbound egress policy or a DNS-pinning proxy against a malicious DNS-rebinding host.
- The DO checks current membership before each webhook delivery. Removed members lose their subscription.
- `list_recent_events` is the tool fallback for clients that do not implement Events.

## Verification still required

Run the step's typecheck, Vitest suite, Neon migration and tenant data matrix. Then test poll and webhook deliveries against an HTTPS receiver under your control. The Events extension is Beta; verify Claude and ChatGPT support separately against the current client support matrix. No deployed endpoint or client screenshot is claimed by this source change.
