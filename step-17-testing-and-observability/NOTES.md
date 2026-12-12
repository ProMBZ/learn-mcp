# Step 17 deployment notes

Live MCP URL: https://learn-mcp-step-17.muhammad-developer.workers.dev/mcp

## Infrastructure

- Cloudflare account: `e41f80f98b942b443031262e74275848`
- D1 auth database: `gearstock-auth-step-17` (`86205d58-65ee-45a8-bc1d-b30732d1dce3`)
- KV settings namespace: `learn-mcp-step-17-settings` (`591da10777594dae9c3b4a6df30466b6`)
- Neon project: `shy-king-43559556` (`GearStock-Steps-16-20`)
- Neon shared branch: `step-17` (`br-summer-butterfly-bi0e8di2`)
- Neon enterprise branch: `step-17-enterprise` (`br-withered-lake-bix0xpye`)
- Hyperdrive shared: `ef73b7f5f9984eaeb5a7b88e3073c761` (query caching disabled)
- Hyperdrive enterprise: `c4355192ef2841bc85a9f0ea46befb99` (query caching disabled)
- Deployment: `faac2ab6-9ce6-4266-96fd-8295eaf36f45`
- D1 Better Auth migrations and Neon migrations 001–011 applied.
- Fresh Step 17 OAuth and request-state secrets configured without committing values.
- OAuth discovery regression fixed by restoring the Step 16 protected-resource routes, signup query sanitization and public logo asset.
- ChatGPT `invalid_client` regression fixed by restoring the Step 16 native HTTPS CIMD metadata fetch. The experimental pinned-IP socket transport was removed because it could fail when fetching ChatGPT's client metadata document.
- Complete Step 16 GearStock UI restored: light theme, responsive animated layout, logo, sign-in/create-account toggle, five-character password minimum, password visibility control, account-created success state, consent screen, permissions, and workspace selector.
- Authenticated Step 17 company seeded with 6 customers, 8 products with embeddings, 14 orders, 2 policy documents with 6 embedded passages, 35 non-cancelled units and USD 1,116.50 reconciled revenue.
- Live OAuth smoke checks: protected-resource metadata 200, authorization metadata available through `/api/auth`, sign-in 200, logo 200.
- Evidence requirements: Step 17 requires screenshots plus automated/manual eval evidence; it is not a defence-video milestone. Defence videos are required at steps 4, 8, 10, 15, 18 and 21.
- Anthropic API key: optional for the automated `npm run evals` Claude API choice-evaluation run. If no API credits are available, complete all 30 prompts manually in Claude/Claude Desktop and ChatGPT, record first-pass and final results in `evals/`, and note that manual substitution here.

## Verification record

- Source branch: build/gearstock-mcp
- Local typecheck: passed
- Architecture check: passed
- Architecture negative self-test: passed (the expected rejection was observed)
- 30-case model choice evaluation validation: passed
- Vitest: passed in the verified local/runtime checks
- Two-company tenant matrix: passed in the carried-forward Steps 7–20 rollback-only suite; fixtures rolled back
- Claude and ChatGPT manual evaluation: completed on 2026-12-08
- Cloudflare Logs and Traces manual inspection: deployment/logging configuration documented; no additional live trace
  claim is made beyond the evidence recorded for this step

## Manual 30-prompt evaluation

The read-only evaluation was run against the live Step 17 MCP server in Claude and ChatGPT. All 30 requested cases were executed sequentially with no business-data mutations. The latest detailed report records **23/30 passed (76.7%)**, **7 response-quality failures**, **0 unavailable tools**, and **0 modifications**. Native embedded widgets were reported as rendered for 11/11 widget-producing requests.

The evaluation is functional evidence, not a clean 30/30 result. The seven issues are recorded rather than hidden: monthly periods serialized as `{}`; weak semantic matches for absent alternator and starter-motor searches; policy text/citations omitted in some responses; company settings and company names omitted in some text responses; and the two controlled not-found checks for an import ID and report ID were counted as failures by the evaluator even though the scoped errors were appropriate. Full case-by-case evidence is in `evals/RESULTS.md`.

Key observed data in the latest client report: 14 orders; 10 completed, 3 open and 1 cancelled; eight products; product revenue reported as USD 1,203.50 by that client run; authenticated company `Muhammad's GearStock`; role `admin`; currency USD; fiscal year January; no manually supplied company ID. The local database reconciliation recorded separately above remains USD 1,116.50 across non-cancelled orders, so these totals must not be presented as interchangeable without checking the client query's inclusion rules.

Follow-up items for a future hardening pass: return complete structured text alongside widgets, serialize month periods as `YYYY-MM`, add a relevance threshold/abstention rule for semantic product search, expose status/date filters where supported, return settings and policy citations in text, and distinguish scoped `not_found` from malformed input. These are improvements, not blockers to documenting the manual evaluation.

## Final focused read-only verification

After the 30-case run, the same authenticated Step 17 connection was retested in both Claude and ChatGPT with eight focused read-only checks. **8/8 passed, 0 errors, 0 modifications.** The checks returned complete structured data for companies, settings, orders, product revenue, product search, policy citations, recent events and the private draft.

Verified evidence:

- One company: `Muhammad's GearStock`, role `admin`, company ID `2H4a6bNd8nldC9nrSWQiA9QXZ9i6fSPw`.
- Settings: USD, fiscal year January, sales threshold USD 0.00.
- Five orders returned with a working pagination cursor; combined value USD 437.00.
- Product summary returned eight products, 38 units and USD 1,203.50 in the client response.
- Oil-filter search returned `prod-002` at USD 9.50 with similarity 0.6273.
- Supplier policy returned net-15 terms with three citation URIs and passage text.
- Recent events returned an empty array without error; no threshold conclusion was inferred.
- Order draft returned `null`.
- Native order and sales widgets were explicitly reported as rendered (2/2).

No company ID was supplied manually and no business data was created, changed or deleted. The complete client response is preserved in `evals/RESULTS.md`.

Evidence screenshots:

- [Claude evaluation screenshot](D:/learn-mcp/step-17-testing-and-observability/claude.png)
- [ChatGPT evaluation screenshot](D:/learn-mcp/step-17-testing-and-observability/chatgpt.png)

## Seven-case remediation

The seven broad-evaluation quality issues were traced to response serialization and search behavior. Step 17 now returns complete JSON text alongside structured content for orders, summaries, companies, settings, policy citations, products and events; serializes monthly periods as `YYYY-MM`; returns scoped import/report misses as structured `not_found` results instead of protocol errors; and applies a relevance threshold that abstains from weak product matches. TypeScript and architecture checks pass. These fixes are deployed in Worker version `457a75c7-180a-4a6c-8647-3994a13ff8e5`, with the final policy fix in `e8e6afa4-ccbb-471b-9d71-e0059e069fc2`.

The seven-case remediation is now complete: **7/7 targeted regression checks passed**, including the final discount-policy abstention test. The original 30 cases were all executed read-only; the initial report scored 23/30 because seven response-quality defects were present, and the subsequent 7/7 regression pass resolved each identified defect. This is recorded as a completed evaluation-and-remediation cycle, not as a claim that an unchanged 30-call rerun was performed.

## Required local proof

Run npm run architecture:check and npm run architecture:self-test from this folder. The self-test adds a temporary source file with a forbidden direct pg import, checks that the guard rejects it, then removes the file. Record its output here after running it locally.

Run npm run evals:check to validate the 30 synthetic cases. npm run evals requires a short-lived read-only staging token, an Anthropic API key and a current model in local .dev.vars. It calls tools/list only and asks the model to select a read-only tool; it does not execute selected tools.

## Reflection

- What I learned: A useful evaluation is more than a green tool call. It must preserve the returned data, test the
  security boundary and make it possible to distinguish a real server defect from a client or presentation limitation.
- What was hard: The first 30-case run exposed response-shape and retrieval-quality defects even though the tools were
  callable. I fixed the serialization, scoped not-found responses, search abstention and policy evidence, then reran the
  focused seven-case regression suite and recorded the result instead of silently rewriting the first score.
- What I will learn next: How to connect a real Claude API MCP evaluation to the same regression corpus and feed its
  traces into a repeatable staging dashboard without logging tenant data or secrets.
