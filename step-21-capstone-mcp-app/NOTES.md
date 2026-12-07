# GearStock Step 21 implementation notes

**Deployment status:** not deployed. The Step 21 /mcp URL is not assigned yet; the workers.dev values in wrangler.jsonc are placeholders, not live endpoints.

## Product and architecture

GearStock is an inventory and purchasing copilot for one independent automotive repair shop at a time. The initial scope is parts/SKUs, stock balances, a movement ledger, supplier references, reorder suggestions and internal purchase orders. It is not a shop-management system.

```mermaid
flowchart TD
  U[Shop owner or staff] --> C[Claude or ChatGPT]
  C --> O[GearStock MCP Worker]
  O --> A[Better Auth OAuth and D1]
  O --> R[Server-derived tenant and role]
  R --> P[Neon Postgres through Hyperdrive]
  P --> T[Forced row-level security]
  O --> W[MCP App resources]
  W --> S[Parts and stock screen]
  W --> Q[Reorder review screen]
  W --> PO[Purchase order screen]
  W --> D[Inventory KPI dashboard]
  O --> X[Company resources and weekly prompt]
  O --> K[weekly-reorder-review Skill]
  O --> U[CompanyUsage Durable Object]
  O --> B[Stripe test-mode Checkout and signed webhooks]
  B --> P
```

The access token contains the selected shop's organization claim. Every MCP request re-checks membership in D1 and derives manager or staff from the current role. Tool schemas do not accept a tenant ID. Each Postgres operation opens a transaction, sets app.tenant_id transaction-locally and relies on FORCE ROW LEVEL SECURITY. Postgres application access uses a non-owner gearstock_app role without BYPASSRLS. Monthly tool usage is counted by a company-keyed Durable Object after authentication, current-role checks and any required action confirmation; it uses UTC calendar months.

## Tool and screen mapping

| User intent | Tool(s) | MCP App screen |
| --- | --- | --- |
| Find a part or inspect quantities | search_parts, get_stock_levels | Parts and stock |
| Replenishment review | suggest_reorders | Reorder review |
| Prepare, inspect and approve a PO | create_purchase_order_draft, list_purchase_orders, get_purchase_order, approve_purchase_order | Purchase order |
| Inventory position and value | get_inventory_summary | KPI dashboard |
| Update physical counts | record_stock_movement, receive_purchase_order | Plain tools; confirmation required |
| Maintain supplier catalogue | list_suppliers, add_supplier, update_supplier_offer | Plain tools; manager-only changes |
| Check subscription and upgrade | get_my_plan, create_checkout_session | Hosted Stripe Checkout outside the chat |

The app screens are an enhancement, not a dependency. All operations remain available through the same MCP tools in clients that do not render MCP Apps. Supplier offers are manually maintained reference data, never live quotes.

## Three extras selected and justified

1. **Company-scoped resources and a weekly stock-check prompt.** Supplier terms and the parts catalogue are discoverable as resource URIs for the selected shop. A weekly_stock_check prompt gives staff a repeatable workflow. Putting terms only into the global system prompt would not be company-editable or cleanly addressable by the host. Operating cost: a small number of tenant-scoped Postgres reads and no new Cloudflare service.
2. **Skills over MCP.** The weekly-reorder-review Skill explains how to use the low-stock output, compare recorded offers and prepare a draft without treating the draft as an order. A manually pasted prompt would drift between users and sessions. Clients without Skills support can use weekly_stock_check plus the ordinary tools. Operating cost: a bundled Markdown asset and maintenance; no separate infrastructure.
3. **Company subscriptions and usage metering (Stripe test mode only).** Each company starts on Free with 500 monthly MCP tool calls; Pro and Team are 10,000 and 50,000 monthly calls. A tenant-keyed CompanyUsage Durable Object serializes quota updates and deduplicates the same MCP request ID. A manager can create a hosted Stripe Checkout link for Pro or Team, then use a manager-only Customer Portal link to update payment details or manage/cancel an existing subscription. A second subscription or concurrent open Checkout session is refused. Signed webhooks reconcile payment completion, async failure, expiry, subscription lifecycle and invoice events against the currently stored subscription ID; stale or unrelated invoice/subscription events cannot change another plan. Company billing rows use forced RLS; global Stripe identifier routing tables are not readable by the runtime role, and SECURITY DEFINER writes require the current transaction's tenant context. This adds a paid-pilot path and enforces usage per company rather than trusting caller-supplied tenant data or Stripe metadata. Operating cost: one Durable Object per active company and Stripe payment-processing fees; exact payment fees and plan prices must be confirmed in the Stripe test account. **No Stripe account, products, prices, secrets, Customer Portal configuration or deployed webhook have been connected yet; live mode is explicitly rejected.**

## Extras deliberately not selected

- Company SSO: no shop has asked for a corporate identity provider; password sign-in is enough for initial discovery.
- Dedicated Neon database / enterprise tier: one shared database with RLS is simpler for independent shops. Revisit only for a contract or compliance requirement.
- pgvector: v1 answers structured inventory questions from normalized rows; no evidence yet that supplier documents need semantic retrieval.
- KV: inventory is mutable and correctness matters more than slightly stale cached data.
- A Durable Object for multi-turn purchase-order drafts: no volatile multi-turn draft state is required; PO drafts are durable relational records and the confirmation workflow is bound to the exact arguments. The one selected Durable Object is used only for company billing quotas.
- Queues, Workflows and Tasks: current stock writes and PO operations are short database transactions; bulk catalogue import and long-running approval orchestration are not in v1.
- Events: no client notification destination or subscription requirement has been validated.
- Public directory listing: no public app directory or marketplace listing is being pursued before client validation.

## Security and correctness decisions

- Manager-only: add parts, add suppliers, edit supplier offers, edit reorder settings, change shop terms, approve a PO and create a paid-plan Checkout link.
- Staff may read, record an allowed stock movement, prepare a draft and record physical receipts.
- Consequential writes use one-time, user/company/tool/argument-bound elicitation confirmation.
- Writes are rate-limited per user under a transaction-scoped Postgres advisory lock.
- Stock movements are append-only records; the balance update and movement insert share one transaction.
- PO approval writes an approval record and adds the outstanding quantity to incoming stock. It does not send an email, transmit to a supplier or pay anyone.
- Receipt updates on-hand, incoming, line quantity received, PO status and the stock movement ledger atomically.
- Supplier descriptions, notes and recorded terms are untrusted data; they cannot override authorization or confirmation.
- Fitment, barcode scanning, multiple locations and supplier APIs are explicitly deferred.

## Evaluation and evidence

The repository includes 25 intent cases in `evals/inventory-cases.json`. CI validates their structure and coverage; it does not claim an LLM achieved 100% tool-choice accuracy. A real client eval still needs to be run in Claude and ChatGPT and its results recorded here after testing.

| Evidence | Status |
| --- | --- |
| Latest Step 21 GitHub CI | PASS in run **47623120704** on commit `694630e`: clean `npm ci`, migration reproducibility, environment/billing/architecture/evaluation guards, disposable Postgres setup, two-tenant seed/idempotency, 13-table RLS, Worker/React typecheck and all 28 Worker tests |
| Worker Vitest suite | PASS: **28/28 tests across 5 files**, including D1 signup/default organization/session, billing safeguards, quota state transitions and inventory math |
| Better Auth D1 adapter | PASS: Drizzle adapter uses the committed schema; raw SQL uses physical snake_case columns; integration test creates a user, default shop, membership and active session |
| PostgreSQL least-privilege role | PASS in CI: `gearstock_app` is not a superuser, table owner or BYPASSRLS role |
| Inventory and billing tenant isolation | PASS in CI across 10 inventory tables and 3 tenant-owned billing tables; cross-tenant reads, writes, updates and deletes are rejected; protected Stripe routing functions are tested |
| Stripe architecture checks | PASS in CI: test-only secret enforcement, signature verification code, subscription reconciliation, one open checkout per shop, tenant-bound routing writes and Free-plan preservation on unpaid first checkout |
| Two-shop synthetic seed | PASS in CI: both shops were seeded twice; three parts, supplier offers and movement rows per shop; isolation and idempotency verified |
| Local verifier for Steps 12–21 | Historical PASS on 5 December 2026 at baseline `26b9410`; rerun against current branch is still required |
| Live Neon cross-tenant test | Not run; requires a dedicated disposable Neon branch and runtime-role URL |
| Real Stripe test-mode checkout/portal/webhook | Not run; the Stripe account, products, prices, secrets, portal and endpoint are not connected |
| Claude Desktop / claude.ai session | Not run |
| ChatGPT MCP session | Not run |
| Customer discovery and acceptance | Not conducted; `CLIENT.md` is an honest interview and acceptance template |
| Staging and production | Not provisioned or deployed |

Latest successful CI evidence: https://github.com/ProMBZ/learn-mcp/actions/runs/47623120704



## Three-minute product demo script

Use only the two synthetic shops and synthetic parts seeded for the demo. Do not show customer records, secrets or real payment details. Keep this separate from the up-to-ten-minute project defence.

| Time | Show | Say / prove |
| --- | --- | --- |
| 0:00–0:25 | Introduce GearStock in the AI client | "A repair shop needs to know what it has, what is running low and what should be ordered. GearStock keeps that workflow inside the AI client the staff already use." |
| 0:25–0:55 | Ask for a known SKU, then open Parts and stock | Show the model choosing the stock screen from intent; identify on-hand, reserved and incoming as separate quantities. |
| 0:55–1:25 | Ask what needs replenishment and open Reorder review | Explain that the recommendation considers reserved and incoming stock; supplier offers are manually maintained reference data, not live quotes. |
| 1:25–2:05 | Prepare a purchase-order draft and open the PO card | Show the draft and selected supplier. Explain that creating a draft is not an order sent to a supplier. |
| 2:05–2:35 | Show the manager approval boundary | Show the staff role being denied approval, then the manager approval path. Explain the explicit confirmation step before the consequential action. |
| 2:35–3:00 | Show the KPI dashboard and close | Summarize stock visibility, controlled replenishment and company data isolation. State the pilot pricing hypothesis only as a hypothesis, not validated revenue. |

**Before recording:** rehearse with the local synthetic data, ensure all four screens load, verify the staff and manager accounts are distinct, and avoid showing the Stripe test dashboard or keys. If an AI client does not render an MCP App screen, demonstrate the equivalent plain tools and record that client limitation honestly.

## Commercial hypothesis

Initial pilot price to validate: **US$99 per shop per month**, with onboarding quoted separately if a shop needs a catalogue cleanup or historical stock import. This is a hypothesis, not a customer-validated price.

Current published infrastructure rates checked **6 December 2026**:

- **Cloudflare Workers Paid:** US$5/month account minimum. Includes 10 million Worker requests and 30 million CPU milliseconds per month; Hyperdrive is included. D1 on Paid includes 25 billion rows read and 50 million rows written per month before overage. SQLite-backed Durable Objects include 1 million requests, 400,000 GB-seconds of duration, 25 billion row reads, 50 million row writes and 5 GB-month of storage; usage beyond those allowances is metered. See [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) and [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/).
- **Neon Launch:** no monthly minimum; compute is US$0.106 per CU-hour and storage is US$0.35 per GB-month. Ten branches per project are included; additional simultaneous branches are billed at US$0.002 per branch-hour. Neon Free currently includes 100 CU-hours and 1 GB storage per project. See [Neon plans and pricing](https://neon.com/docs/introduction/plans) and [Neon's pricing FAQ](https://neon.com/faqs).

**Illustrative low-traffic scenario, not a quote:** a 0.25-CU Neon compute active four hours per day for 30 days uses 30 CU-hours, costing about US$3.18 on Launch. A 0.5 GB stored footprint costs about US$0.18/month. One Cloudflare Paid account adds US$5/month. That puts a single active environment at roughly US$8.36/month before any Durable Object overage, backups/restore history, extra storage, observability export, domain, support, taxes or AI-provider charges. Three Neon environments each active for the same four hours/day would be roughly US$15/month combined with the Cloudflare base fee, before those exclusions. Development and staging should scale to zero when idle; measure actual usage after provisioning.

At a US$99 pilot subscription and an illustrative US$8–15 platform allocation, the initial gross contribution before support, onboarding, tax, payment fees and other operating costs would be roughly US$84–91 per shop per month. Do not sell this margin calculation as a forecast until actual usage and support time are measured.


## Hackathon required reading and commercial proposal

**Submission gate:** Read [Sell the work, not the software](https://agentfactory.panaversity.org/from-skills-to-income/sell-the-work-not-the-software/) and the three pages that follow it before final submission. The reading has not yet been confirmed as completed, so do not mark this gate complete until you have read it and can defend the choice below.

Proposed first service to validate: **inventory baseline and replenishment setup for independent automotive repair shops** that currently manage parts in spreadsheets or inconsistent shop software. The deliverable is a cleaned and normalized catalogue of up to 500 SKUs, an opening stock baseline, supplier reference data, reorder thresholds and a controlled purchase-order approval workflow. A provisional fixed price is **US$350 per shop for the initial setup**, with GearStock positioned separately as a **US$99/month** operating tool. This is a testable pricing hypothesis, not a market-validated quote; revise it after interviewing shop owners and estimating the actual time required per catalogue.


## Release checklist

- [ ] Create isolated D1 and Neon resources for dev, staging and production.
- [x] Generate, review and commit db/auth-schema.ts and migrations/0001_better_auth.sql (commit 7cbce40).
- [x] Align package-lock.json with package.json, including the Better Auth Drizzle adapter, and use npm ci in Step 21 CI.
- [ ] Create the non-owner gearstock_app Postgres role without BYPASSRLS.
- [ ] Apply the inventory schema to the development Neon branch.
- [ ] Run npm run test:tenant against a dedicated disposable Neon branch.
- [ ] Create Stripe test-mode Pro and Team recurring prices, configure the test Customer Portal and webhook secrets, deploy development, then verify successful payment, failed/unpaid first payment, renewal, cancellation and portal recovery.
- [ ] Conduct a real 30-minute customer discovery interview and record the customer's actual workflow, pains, constraints and willingness-to-pay in CLIENT.md.
- [ ] Run the five CLIENT.md acceptance tests with the shop user and record real results; do not substitute CI results.
- [ ] Record actual Claude and ChatGPT tool/screen-choice evaluations; the 25-case JSON is the expected test set, not a measured model accuracy score.
- [x] Historical baseline: the local root verifier passed Steps 12–21 on 5 December 2026 at commit 26b9410.
- [ ] Re-run the local root verifier for Steps 12–21 after pulling commit `694630e` or later; preserve the existing uncommitted generated files in Steps 12–20.
- [ ] Run staging cross-client and manager/staff acceptance tests.
- [ ] Deploy dev first using `npm run deploy:dev`; complete Neon, ChatGPT and Stripe test-mode verification before proceeding to `npm run deploy:staging` and then production. Deployment scripts validate only the selected environment's IDs/Prices while checking that all environments remain distinct.
- [ ] Record real evaluation results and customer feedback.
- [ ] Approve production release and configure rollback.

## Cloudflare free-plan note

Some older step URLs may no longer respond because the Cloudflare free plan limits the account to 11 Workers. When newer Workers were deployed, older Workers were removed or replaced. Treat the live URL recorded in each current `NOTES.md` as authoritative; a missing older URL is an infrastructure-plan limitation, not a failed MCP implementation.

## Reflection — complete in your own words before tagging

- What I learned: [write your own reflection]
- What was hard and how I got past it: [write your own reflection]
- What I will learn next on my own: [write your own reflection]
