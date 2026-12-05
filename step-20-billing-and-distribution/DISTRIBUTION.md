# GearStock Step 20 — billing and distribution runbook

## Stripe test-mode setup

This step intentionally blocks live-mode Stripe secret keys. Create two recurring prices in Stripe test mode and copy their price IDs into the Step 20 STRIPE_PRICE_PRO and STRIPE_PRICE_TEAM vars for each environment.

Set these Worker secrets separately in dev, staging and production:

- STRIPE_SECRET_KEY — must start with sk_test_
- STRIPE_WEBHOOK_SECRET — the signing secret for the corresponding test-mode webhook endpoint; must start with whsec_

Never place either secret in wrangler.jsonc, source control, an eval file or a screenshot. .dev.vars.example contains placeholders only.

Create a Stripe test-mode webhook endpoint at https://<step-20-worker-host>/stripe/webhook. Subscribe to:

- checkout.session.completed
- customer.subscription.updated
- customer.subscription.deleted
- invoice.payment_failed
- invoice.payment_succeeded

Copy that endpoint's signing secret into the matching Worker environment. Each environment must use its own endpoint signing secret. The webhook handler verifies the timestamped HMAC signature, looks up the checkout session through a narrowly scoped company directory, applies tenant RLS before changing the company plan, ignores duplicate event IDs, and rejects stale subscription events.

## Plans and quota model

| Plan | Monthly tool-call allowance | Stripe |
|---|---:|---|
| Free | 500 | No subscription |
| Pro | 10,000 | Test-mode recurring price |
| Team | 50,000 | Test-mode recurring price |

The limit is enforced in a company-scoped Durable Object. The Worker consumes usage before dispatching a tool; the UI is not trusted to enforce quotas. get_my_plan and create_checkout_session are exempt so administrators can inspect usage and recover from a quota block. Repeated request IDs are idempotent inside the usage meter.

When a subscription is cancelled, the company returns to the Free plan. A failed payment moves it to past_due; normal tools are blocked until a valid billing event restores an active subscription. A queued import or report must re-check plan status before continuing work.

## Distribution mode

Set DISTRIBUTION_MODE=private for a private client deployment. For a public ChatGPT directory/listing, set DISTRIBUTION_MODE=public. This disables in-chat Checkout-session creation while retaining server-side plan and usage enforcement. Manage upgrades through an external account portal in that distribution. For a private client deployment, keep DISTRIBUTION_MODE=private.

Do not claim the product is publicly listed or Stripe-live. This repository step is a test-mode distribution implementation, not a public launch.

## Privacy and terms checklist

Before inviting external shops, publish:
- A privacy policy explaining company data, authentication, billing status, webhook events, audit records, retention and deletion requests.
- Terms covering subscription changes, cancellation, quota windows, acceptable use and third-party Stripe processing.
- A support contact and incident-response procedure.

Do not copy production customer data into test accounts or CI artifacts.

## Test account checklist

- Create an owner account and a second company member.
- Verify a member cannot create a Checkout session.
- Verify the owner can create Pro and Team test Checkout sessions.
- Verify checkout.session.completed updates only the company linked to the stored Checkout session ID, even if Stripe metadata contains a different company ID.
- Deliver the same Stripe event twice; the second delivery must be a no-op.
- Deliver an older subscription event after a newer event; it must not roll back the newer plan.
- Send 20 concurrent tool calls against a small test quota; no more than the quota may pass.
- Cancel the subscription while a job is queued; the job must stop at its next plan-status check.
- Set DISTRIBUTION_MODE=public; Checkout creation must be blocked while quota enforcement still applies.

## Client and directory submission

Use CLIENT-TEST-PLAN.md and SECURITY.md as the test evidence base. Prepare screenshots of the private UI, test-mode plan screen, successful webhook verification and quota rejection. Remove all customer names, tokens, IDs and Stripe session URLs from evidence.

The directory/distribution application should only be submitted after real-client testing, published privacy/terms pages, a support path and a production security review. No public-listing claim is made by this repository.
