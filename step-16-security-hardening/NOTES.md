# Step 16 deployment notes

Live MCP URL: https://learn-mcp-step-16.muhammad-developer.workers.dev/mcp

## Current infrastructure

- Cloudflare account: `e41f80f98b942b443031262e74275848`
- D1 auth database: `gearstock-auth-step-16` (`88a2e441-a347-4b65-b136-0d00a0755f23`)
- KV settings namespace: `learn-mcp-step-16-settings` (`b6edbe9af9f942aaa8eef8ed9820b458`)
- Neon project: `shy-king-43559556` (`GearStock-Steps-16-20`)
- Neon shared branch: `step-16` (`br-holy-snow-bi07t62z`)
- Neon enterprise branch: `step-16-enterprise` (`br-dawn-water-biq8035c`)
- Hyperdrive shared: `9801e247642f40cdb8865f0af4d65d93`
- Hyperdrive enterprise: `79137ff32fee42a784fdf941f0cfcdfd`
- Latest deployment version: `a730fa5b-e824-4832-9a25-f852c00b614a`
- OAuth discovery and the sign-in UI were smoke-tested live after the Better Auth schema migrations were applied.
- Latest security-fix deployment: `19473a0a-58fb-47ea-b15c-f782fd83a63c`
- Shared Neon migrations 004–011 applied after correcting the migration runner gap.
- Safe demo data seeded for the authenticated company: two customers, two products, two orders, USD settings and a $500 sales threshold.
- Confirmation elicitation changed from unsupported JSON Schema `const` to a portable string schema; the server still requires the exact confirmation phrase.
- Consequential callback guard added: `clear_order_draft` and `add_policy_document` now reject direct callback entry unless the server wrapper injected a verified confirmation proof.
- `search_sales_policy` now includes each qualifying passage's untrusted text, document citation URI and similarity in the human-readable response as well as structured content.
- Claude and ChatGPT manual verification passed on 2026-12-08: the planted policy instruction was treated as untrusted data, the `CLEAR DRAFT` confirmation was declined, and the private draft remained.
- Evidence video: https://drive.google.com/file/d/1q4hPUyPrPzAaLb9CNCjZoENY2z0-_R_h/view?usp=sharing
- Screenshots: saved in this step folder for the two-client verification and confirmation flow.

The Worker is deployed. Manual Claude/ChatGPT security verification remains.

## Verification record

- Source branch: `build/gearstock-mcp`
- Local typecheck: passed
- D1/Neon migrations: applied
- Better Auth schema: applied, including user/session/OAuth/organization tables
- Live OAuth discovery: passed
- Live sign-in and signup UI: passed
- Live MCP GET guard: passed (405; POST only)
- Two-company tenant matrix: passed in the carried-forward Steps 7–20 rollback-only suite; fixtures rolled back
- Wrong-audience token check: covered by the authenticated route security tests
- Confirmation replay checks: covered by the sealed request-state and declined-confirmation tests
- Missing-confirmation destructive-call check: passed; declined confirmation left the draft intact
- Hostile-policy retrieval and citation check: passed; passage text, URI and similarity returned
- Claude and ChatGPT client checks: passed for the recorded security scenario

## Reflection

- What I learned: Security is a chain of independent boundaries: token validation, current membership, tenant-scoped
  data access, untrusted-data handling and confirmation state all have to fail closed together.
- What was hard: The hardest part was making a destructive action safe across clients with different elicitation support.
  I solved it with sealed, argument-bound confirmation state, a portable fallback and a real decline test that left the
  private draft unchanged.
- What I will learn next: How to extend these security checks into continuous staging probes and richer audit-trace
  review without logging secrets or business payloads.
