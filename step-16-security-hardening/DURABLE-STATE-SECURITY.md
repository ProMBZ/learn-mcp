# Step 11 Durable Objects security review

## Identity and isolation

- The Worker obtains \`userId\` and \`orgId\` from the verified MCP authorization context. Draft tools do not accept either identifier as input.
- Durable Object names include both the selected company and the signed-in user, so a user's draft in one company is distinct from that user's draft in another company.
- Draft customer and product IDs are checked against the selected company's Neon data before a line is written to Durable Object storage.
- Draft submission re-checks the customer and products, loads prices from the selected company's catalogue, and writes the order through the transaction-scoped tenant database helper.
- The database's forced RLS remains a second boundary; the Durable Object is not the source of tenant authority.

## State integrity

- The Durable Object validates customer/product ID lengths and quantity bounds before storing a line.
- A draft is bound to one customer; the object rejects attempts to mix customers in one draft.
- Drafts have a 24-hour expiry, checked on read and enforced with a Durable Object alarm.
- Write quotas are persisted in Durable Object storage and isolated by company/user object identity.
- Submitted drafts use a unique \`(org_id, draft_id)\` index in Neon. Retries can return the already-created order instead of creating another order.
- Tool handlers require explicit user confirmation before submission, and clear-draft is marked destructive.

## Internal boundary

The Durable Object class is reached through the Worker binding, not exposed as a public route. Keep all calls behind the authenticated Worker handlers; do not add a public proxy to the object. Do not log draft contents, tokens, database URLs or customer PII.

## Remaining tests before production claims

The current unit tests cover draft add/read/clear, single-customer enforcement and the persistent write quota. Still verify the alarm after time advances, object separation for two users and two companies, and idempotent submit retries against a disposable Neon branch. Do not claim those checks passed until they have been executed.
