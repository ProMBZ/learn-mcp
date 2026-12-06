# Hackathon and project defence guide

Use this as a speaking aid, not as a script to recite. The grader will ask follow-up questions. Explain the decisions in your own words and open the actual code when asked.

## What the hackathon is

The Build and Sell MCP Apps challenge is the practical capstone for the CCDV-F Bootcamp Part I. It asks participants to build and defend a real business MCP application across 21 incremental steps. It is not a speed-coding contest or a quiz. The judging looks at working features, security, understanding of the code and business value.

The challenge is open to people in Pakistan, is free to enter and closes on **13 December 2026 at 11:59 PM PKT**. Selected participants may be invited to work with Zia Khan and his team on Business MCP Apps for international customers. Selection is merit-based and is not guaranteed by submitting.

Official links:
- Hackathon announcement: https://github.com/panaversity/learn-mcp/blob/main/docs/fde-hackathon.md
- Submission rules: https://github.com/panaversity/learn-mcp/blob/main/SUBMITTING.md
- Submission form: https://forms.gle/u1m8F7UjDJxk3J9M6

## What the 21 steps build

Step 00 is a readiness check, not one of the 21 graded steps. Steps 22–24 are separate certification exam preparation, not part of this hackathon.

| Step | Topic | What it builds or teaches |
| --- | --- | --- |
| 1 | Hello World | A minimal remote MCP server hosted on Cloudflare Workers |
| 2 | Tool design | Well-described, validated MCP tools with clear inputs and outputs |
| 3 | Resources and prompts | Reusable business context and prompt templates exposed through MCP |
| 4 | Authentication | Better Auth, D1 sign-in, user identity, organizations and roles |
| 5 | Relational databases | Normalized Postgres business data on Neon and read-only data tools |
| 6 | Production data access | Hyperdrive connections, transactions, pagination and row-level security |
| 7 | Multi-tenancy | Tenant context, shared/dedicated database choices and cross-tenant isolation tests |
| 8 | Semantic search | pgvector, embeddings, retrieval evaluation, citations and safe abstention |
| 9 | MCP Apps | Interactive React interfaces rendered inside a supported AI client |
| 10 | Skills over MCP | Reusable workflow instructions delivered to the model through MCP |
| 11 | Durable Objects | Durable, strongly consistent state for a specific user or tenant |
| 12 | Queues | Asynchronous, retryable background processing for bulk work |
| 13 | Workflows | Durable multi-step jobs with retries and persisted progress |
| 14 | Tasks | Standard MCP support for long-running work and task status |
| 15 | Events | Standardized event delivery and subscriptions |
| 16 | Security hardening | Threat modelling, token checks, least privilege, confirmations, prompt-injection boundaries and audit |
| 17 | Testing and observability | Automated tests, evals, logs and traces |
| 18 | Deploy and test | Deploy the MCP server and test it in Claude and ChatGPT |
| 19 | Generative UI | Intent-driven dashboards where the model selects an appropriate approved interface |
| 20 | Billing and distribution | Plans, usage limits, Stripe test-mode billing and distribution preparation |
| 21 | Capstone | A new client product designed, built, tested, priced and defended as an FDE |

Steps 1–20 progressively build Stockroom's sales assistant. Step 21 is a new product: GearStock, an inventory and purchasing copilot for independent automotive repair shops.

## Explain GearStock in 30 seconds

"GearStock helps an independent repair shop check parts and stock, understand what needs replenishment, compare the supplier information the shop has recorded, and prepare purchase orders. Staff can inspect stock and prepare drafts. Managers have the authority to approve purchase orders and manage supplier and reorder settings. The model can surface the relevant screen inside an AI conversation, while the MCP tools remain the business interface behind it."

## Explain the architecture in 60 seconds

"Claude or ChatGPT connects to a stateless MCP Worker on Cloudflare. Better Auth handles sign-in and OAuth, with D1 storing identity, organization membership and roles. The organization comes from the verified token, not from a tool argument. Before a tool runs, the server checks the user's current membership and role. Business inventory is stored in Neon Postgres through Hyperdrive. Each database operation starts a transaction and sets the organization as transaction-local context. Every inventory table has FORCE ROW LEVEL SECURITY, and the runtime database role is designed to be a non-owner with no BYPASSRLS. The MCP App screens are optional presentation; the ordinary tools remain available if a client does not render a screen."

## Billing and test-mode Stripe

GearStock has company-level Free, Pro and Team allowances of 500, 10,000 and 50,000 MCP tool calls per calendar month (UTC). A company-keyed Durable Object serializes quota updates and deduplicates repeated request IDs. Every MCP tool call is checked before its handler runs, except the plan lookup and checkout-link tools. Only a current shop manager can request a hosted Stripe Checkout session for Pro or Team or open the Stripe Customer Portal to manage an existing subscription. A second checkout is rejected when the shop already has a Stripe customer or subscription.

Checkout accepts only an `sk_test_` secret and configured test Price IDs. The Worker verifies Stripe webhook signatures, maps Stripe identifiers to the shop through a protected server-side directory, and applies Checkout completion, asynchronous payment, expiry, subscription lifecycle and invoice events idempotently. Directory writes are additionally bound to the current tenant transaction. Only one open Checkout session can exist for a shop, and subscription/invoice events are reconciled against the currently stored subscription ID. An unpaid Checkout session does not activate paid-plan access. Subscription period end is read from the subscription item's current billing period, with a fallback for older Stripe API versions. The webhook does not trust Stripe metadata to choose a tenant. Billing tables are protected by forced Postgres RLS, and the runtime role has no direct access to the global Stripe routing directory.

**What is not claimed:** no Stripe products or prices have yet been created in the user's dashboard, the test Customer Portal has not been configured, no test secret or webhook signing secret has been configured, no hosted test checkout or customer portal session has been completed, and no Stripe event has been delivered to a deployed Worker. Those external integration steps come after the build and CI validation.

## Questions you should be able to answer

**Why does the tool not accept an organization ID?** A caller-controlled tenant selector would let an attacker try another shop's identifier. The server derives the organization from verified OAuth claims and re-checks membership in D1.

**Why use both application checks and Postgres RLS?** The application check enforces who may call a tool and what role is required. RLS is a second boundary at the database: a missed tenant filter in a query should still not reveal another shop's rows.

**Why set tenant context transaction-locally?** A pooled connection must not retain one company's tenant setting and accidentally reuse it for another request. The tenant setting is scoped to the transaction and disappears when that transaction ends.

**Why does GearStock not place supplier orders automatically?** This first version stores supplier reference information and prepares internal drafts. A supplier transmission would be an external, consequential action requiring validated integrations, explicit authorization and a separately tested approval flow. The current product does not claim to have that integration.

**Why are some bootcamp technologies not used in the capstone?** The capstone grades judgment, not the number of technologies. GearStock's inventory writes are short database transactions, so Queues, Workflows, Tasks and Events are not justified in v1. pgvector is unnecessary because the current data is structured; dedicated enterprise databases and SSO need a customer requirement. A Durable Object is used for serialized company-level billing quotas, but not for draft storage. Stripe test-mode billing is included as a selected extra; live payments are not enabled.

**What is the commercial model?** The current hypothesis is US$99 per shop per month after setup, with a separate one-time inventory-baseline setup service. The proposed first-service price is provisional and must be validated with shop interviews; it is not customer-validated revenue.

## Demo video versus project defence

They are two different recordings:

- **Three-minute product demo:** show the customer problem and the GearStock experience, using synthetic data. Focus on finding a part, checking stock, reviewing low-stock suggestions, preparing a purchase-order draft and showing that approval is manager-controlled.
- **Up-to-ten-minute project defence:** show the running app, trace one tool from its input schema through authentication and tenant resolution to the database and output, explain one RLS decision, and explain one meaningful change you made after reviewing and testing AI-generated code.

The capstone defence is a pass/fail gate. A demo video does not replace it.

## Do not claim these are finished yet

The user previously passed the local verifier for Steps 12–21 on commit 26b9410. Better Auth schema generation and its D1 migration have since been committed; a Drizzle-backed D1 runtime adapter and raw SQL column mapping checks were added. Stripe test-mode checkout, webhook handling, per-company quota metering and billing RLS tests are now implemented. The latest Step 21 CI run **47623120704** passed on commit `694630e`: clean `npm ci`, migration regeneration/check, environment and billing guards, architecture/evaluation checks, non-owner Postgres role, schema migrations, repeatable two-tenant seed, 13-table RLS, Worker/React typecheck and **28/28 Worker tests**. This is automated CI evidence, not live provider or customer acceptance evidence. Live Neon provisioning and tenant testing, Cloudflare resource provisioning, deployment, a real Stripe test checkout/webhook, Claude/ChatGPT sessions, screenshots, customer discovery, customer acceptance, the product demo and the project defence remain separate submission work. Do not claim the app is live, customer-validated or tested in ChatGPT until that evidence exists.
