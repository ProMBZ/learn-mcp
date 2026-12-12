# GearStock Step 21 implementation notes

**Deployment status:** production deployed. Live MCP endpoint: `https://learn-mcp-step-21-production.muhammad-developer.workers.dev/mcp`. Root smoke test returned HTTP 200 and the protected MCP endpoint returns the expected OAuth challenge for unauthenticated GET/POST probes.

**Provisioned infrastructure:** Neon project `gearstock-step-21-dev` has isolated `step-21`, `step-21-staging` and `step-21-production` branches. The committed migrations are applied. Hyperdrive configs `learn-mcp-step-21-shared`, `learn-mcp-step-21-staging-shared` and `learn-mcp-step-21-production-shared` use caching disabled and the non-owner runtime role. Step 21 staging and production D1 auth databases are provisioned and migrated. No connection string or secret is stored in this file.

**Implementation audit:** the capstone has passed the architecture, inventory, eval-coverage, auth-migration and environment guards. The boundary and trace contracts are documented in [ARCHITECTURE.md](ARCHITECTURE.md) and [OBSERVABILITY.md](OBSERVABILITY.md). The auth, organization picker and OAuth consent pages now use the proven Step 20 GearStock flow: explicit OAuth metadata discovery, signup OAuth handoff, a real sign-in/create-account toggle, five-character minimum password, compact password visibility control, restored and published GearStock logo asset, and responsive light UI. Client metadata fetching now also uses the proven Step 20 Cloudflare-native HTTPS transport with manual redirect handling, instead of the custom socket transport that caused client metadata fetch failures. The four MCP App widgets use the aligned Step 20 responsive card, table, chart, billing and action styles. Read-only parts tools own the parts widget metadata; the create-part write tool no longer advertises that read-only widget. Confirmation elicitation uses a portable string schema rather than JSON Schema `const`, so clients can display the approval form. Full Worker tests still require the local Hyperdrive connection string; the current local Vitest runtime also reports a `cloudflare:test-internal` startup mismatch that must be resolved or reproduced in CI.

**Production deployment:** Worker `learn-mcp-step-21-production` redeployed successfully on 9 December 2026, latest contract/UI deployment version `5df75785-0d71-43f4-b13f-ae1a372e1fef`. Root, logo asset, OAuth-aware GET/POST MCP probes, protected-resource metadata, authorization-server discovery and the sign-in page returned successfully in the post-deploy smoke test; unauthenticated GET and POST `/mcp` both return the expected OAuth `401` challenge instead of a generic `405`. Auth, request-signing, Stripe test and Stripe webhook signing secrets are configured without printing their values. Production demo seed completed for the explicitly selected shop: 3 parts, 1 supplier, 3 stock balances, 3 supplier offers, 3 opening ledger rows and 1 unapproved draft purchase order. Generic MCP status text is readable and structured widget fields remain clean, without security-label text embedded in SKU, part, supplier or policy values.

**Widget data presentation:** visible `[UNTRUSTED BUSINESS DATA]` wrappers were removed from structured tool results, resources and skills. Inventory values remain data-only through server instructions, strict schemas, tenant scoping and confirmation gates, while widgets display clean SKUs, names, suppliers and policy text.

The clean-widget deployment is live as version `3e989621-801b-4a9e-990a-a4ec4e07da88`; post-deploy checks returned plain `BRK-101` and `Ceramic brake pad set` values without wrapper text. The final contract/UI deployment is version `5df75785-0d71-43f4-b13f-ae1a372e1fef`.

**Step 21 runtime repair and live verification:** the initial seven-call inventory run failed because the write-only `create_part` handler was mistakenly registered with the MCP Apps registrar after its read-only UI metadata was removed. That registrar expects `_meta.ui` during server construction, so every request failed before any tool ran. `create_part` now uses the ordinary MCP registrar, while only read-only tools advertise the parts widget. Production was redeployed as version `559d1a2a-e18d-4c22-953f-e89f454015bc`; the exact seven read-only checks then passed sequentially: `search_parts` returned 1 brake match, `get_stock_levels` returned 3 parts, low-stock filtering returned 2, `suggest_reorders` returned 2 recommendations, `get_inventory_summary` returned 3 active parts / 42 on hand / 2 low-stock / 1 open draft PO, `list_suppliers` returned 1 supplier, and `list_purchase_orders` returned 1 draft. No write tool was called during this verification.

**Cross-client evidence:** Step 21 was tested in both ChatGPT and Claude with all seven read-only checks completed sequentially. The evidence package includes the captured screenshots in this step folder. The separate videos are [Step 21 project defence](https://drive.google.com/file/d/14S3R9dzdKdTKfQWQOEqURTUm-WdVnfa0/view?usp=sharing) and [GearStock product demo](https://drive.google.com/file/d/1psbcIEh11md3wXbWYMDhfDifDYk1Eaxw/view?usp=sharing). The recorded result was 7/7 checks passed, with 0 write operations. The evidence shows 3 active parts, 2 low-stock parts, 2 reorder recommendations, 1 supplier and 1 draft purchase order; no create, update, approval, receipt, transmission or deletion action was performed.

**Final 25-case evaluation:** The complete inventory evaluation was run in both ChatGPT and Claude after the identifier, search, response-text and widget-binding fixes. **25/25 cases passed; 0 failed; 0 unavailable; 0 runtime errors; 0 data modifications.** All 11 consequential write cases displayed confirmation prompts, and every prompt was declined. The post-run state remained unchanged: 3 parts, 42 units on hand, 2 low-stock parts, 1 supplier, and `PO-001` still in draft at USD 849.00. All native widgets were visibly rendered in the user sessions, including the parts/stock, reorder, inventory summary and read-only purchase-orders screens. The screenshots and defense video are attached in this step folder/evidence package.

The final evaluation also confirmed that read responses include their structured records in text, `brake pads` matches `BRK-101`, seeded identifiers are accepted by confirmation-gated write tools, and `PO-001` is a human-readable alias for the seeded internal ID `demo-po-001`. Business data remained tenant-scoped and was treated as data, never as instructions.

## Customer validation status

No external customer interview or shop acceptance run has been completed yet. Step 21 is the build-and-test foundation for a production-ready launch; customer discovery, pilot onboarding and acceptance testing will happen before offering GearStock to real shops. `CLIENT.md` intentionally remains an honest discovery and acceptance template, with no invented customer name, feedback, sign-off or willingness-to-pay evidence.

The current commercial hypothesis is an initial inventory-baseline and replenishment setup service for independent automotive repair shops, followed by a **US$99 per shop per month** operating subscription. This is a hypothesis to validate with customers, not a reported customer commitment.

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
3. **Company subscriptions and usage metering (Stripe test mode only).** Each company starts on Free with 500 monthly MCP tool calls; Pro and Team are 10,000 and 50,000 monthly calls. A tenant-keyed CompanyUsage Durable Object serializes quota updates and deduplicates the same MCP request ID. A manager can create a hosted Stripe Checkout link for Pro or Team, then use a manager-only Customer Portal link to update payment details or manage/cancel an existing subscription. A second subscription or concurrent open Checkout session is refused. Signed webhooks reconcile payment completion, async failure, expiry, subscription lifecycle and invoice events against the currently stored subscription ID; stale or unrelated invoice/subscription events cannot change another plan. Company billing rows use forced RLS; global Stripe identifier routing tables are not readable by the runtime role, and SECURITY DEFINER writes require the current transaction's tenant context. This adds a paid-pilot path and enforces usage per company rather than trusting caller-supplied tenant data or Stripe metadata. Operating cost: one Durable Object per active company and Stripe payment-processing fees; exact payment fees and plan prices are configured in the Stripe test account. **Production test-mode Stripe prices, secret names and the signed webhook secret are configured; secret values are never recorded here and live mode remains explicitly rejected.**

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

The repository includes 25 intent cases in `evals/inventory-cases.json`. CI validates their structure and coverage; the manual Claude and ChatGPT results are recorded above as evidence, while CI itself does not claim an LLM achieved 100% tool-choice accuracy.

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
| Live Neon cross-tenant test | Not independently re-run during this audit; the CI tenant/RLS suite is recorded above and a fresh deployed-branch run remains a release gate |
| Real Stripe test-mode checkout/portal/webhook | Step 20 evidence exists; Step 21 billing was not independently re-run during this audit |
| Claude Desktop / claude.ai session | Manual Claude and ChatGPT Step 21 runs are recorded above; Claude Desktop was not independently re-run |
| ChatGPT MCP session | Manual run recorded above; native widgets were visibly rendered in the supplied evidence |
| Customer discovery and acceptance | Not conducted; `CLIENT.md` is an honest interview and acceptance template |
| Staging and production | Production deployed and smoke-tested; staging configuration is provisioned/documented but was not re-deployed during this audit |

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

**Recording status:** separate project-defence and short product-demo videos are now linked above. The product demo is under one minute and presents GearStock's inventory workflow for repair-shop users.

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

- [x] Create isolated D1 and Neon resources for dev, staging and production.
- [x] Generate, review and commit db/auth-schema.ts and migrations/0001_better_auth.sql (commit 7cbce40).
- [x] Align package-lock.json with package.json, including the Better Auth Drizzle adapter, and use npm ci in Step 21 CI.
- [x] Create the non-owner gearstock_app Postgres role without BYPASSRLS (CI least-privilege check).
- [x] Apply the inventory schema to the development Neon branch.
- [ ] Run npm run test:tenant against a dedicated disposable Neon branch.
- [ ] Create Stripe test-mode Pro and Team recurring prices, configure the test Customer Portal and webhook secrets, deploy development, then verify successful payment, failed/unpaid first payment, renewal, cancellation and portal recovery.
- [ ] Conduct a real 30-minute customer discovery interview and record the customer's actual workflow, pains, constraints and willingness-to-pay in CLIENT.md.
- [ ] Run the five CLIENT.md acceptance tests with the shop user and record real results; do not substitute CI results.
- [x] Record actual Claude and ChatGPT tool/screen-choice evaluations: 25/25 cases passed, all confirmation prompts declined, and widgets visibly rendered in both clients.
- [x] Historical baseline: the local root verifier passed Steps 12–21 on 5 December 2026 at commit 26b9410.
- [ ] Re-run the local root verifier for Steps 12–21 after pulling commit `694630e` or later; preserve the existing uncommitted generated files in Steps 12–20.
- [ ] Run staging cross-client and manager/staff acceptance tests.
- [ ] Deploy dev first using `npm run deploy:dev`; complete Neon, ChatGPT and Stripe test-mode verification before proceeding to `npm run deploy:staging` and then production. Deployment scripts validate only the selected environment's IDs/Prices while checking that all environments remain distinct.
- [ ] Record real evaluation results and customer feedback.
- [ ] Approve production release and configure rollback.

## Reflection

- **What I learned:** This build taught me that an MCP product is a complete system, not just a collection of tools. The useful result came from keeping authentication, company membership, Neon data, Hyperdrive, widgets, confirmations, billing and deployment behaviour connected from one step to the next. I also learned that a result is only trustworthy when the same workflow is checked in the actual clients, with the returned data and the security boundary visible.
- **What was hard and how I got past it:** The hardest part was the repetition: OAuth metadata failures, database and Hyperdrive setup issues, widget registration mistakes, confirmation prompts and differences between Claude and ChatGPT. I worked through them by comparing the failing step with the last working step, reading the real error, changing one boundary at a time, redeploying, and repeating the check. That process changed the project from a server that merely responded into a product with evidence for its important flows.
- **What I will learn next on my own:** Next I will study live cross-company testing and production observability more deeply, then use those skills with a real repair shop pilot. I want to measure whether GearStock reduces stock-counting and purchasing work for shop staff, and use that evidence to improve the workflows and pricing instead of relying only on technical test results.
