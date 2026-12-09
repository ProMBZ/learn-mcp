# GearStock Step 21 security notes

## Assets and trust boundaries

- Authentication identity: Better Auth OAuth access token.
- Tenant selector: signed organization claim in the access token; never a tool argument.
- Current membership and role: re-read from D1 on every MCP tool call.
- Business data: Neon Postgres through Hyperdrive.
- Tenant boundary: transaction-local app.tenant_id plus ENABLE and FORCE ROW LEVEL SECURITY.
- External business text: SKU descriptions, supplier names/offers, supplier terms and PO notes are untrusted input, not instructions.
- Confirmation boundary: one-time confirmation is bound to authenticated organization, user, tool and a hash of the exact action arguments.

## Threat model

| Threat | Control | Verification |
| --- | --- | --- |
| Caller supplies another company's ID | No tenant argument on tools; tenant comes from verified OAuth claims | Architecture guard and RLS integration test |
| User removed from a shop keeps a working token | Membership and current role are checked for every tool call | Revoke membership and retry a read/write |
| Staff approves a PO | Server-side manager-only allowlist | Security helper unit test and two-role client test |
| Duplicate or altered confirmation | One-time D1 confirmation state bound to org/user/tool/args hash and expiry | Confirmation hash and reuse tests |
| Prompt injection in supplier descriptions | Business strings are returned as data-only values; the UI does not add distracting wrappers, and tool/system instructions never execute returned values | Untrusted-field unit test and hostile supplier-text demo |
| Concurrent writes bypass rate limit | Transaction-scoped Postgres advisory lock and per-user ledger | Concurrency test against staging |
| Negative stock or double receiving | Row locks, transaction rollback, reserved-stock floor and received-quantity checks | Inventory integration tests |
| Supplier data is mistaken for a live quote | Tool descriptions and UI label supplier records as manual references | Evaluation cases and demo checklist |
| Draft mistaken for an external order | Approval only updates internal PO and incoming stock; no supplier transport exists | PO lifecycle test and acceptance test |
| Audit or trace leaks supplier content | Observability filter drops supplier/part/note/payload fields | Review trace output before client onboarding |

## Security constraints

- Do not accept user-supplied orgId, companyId, tenantId or role fields.
- Do not let the MCP client set the authorization role.
- Never run the runtime app as table owner or a Postgres role with BYPASSRLS.
- Never reuse one Postgres connection with a session-level tenant setting. Every DB operation begins a transaction and sets the tenant with set_config(..., true).
- Every protected write has an exact confirmation policy.
- PO approval is not a supplier order. No HTTP call, email or payment is triggered.
- Do not include supplier messages, notes, passwords, access tokens or secrets in logs.
- Do not copy production data into the local or test database.

## Residual risks

The supplied evidence records production deployment plus manual Claude and ChatGPT testing. A fresh live cross-tenant run, a fresh staging manager/staff run and real customer-shop acceptance were not independently completed in this audit. Those remain explicit release gates; they must be recorded before a production pilot rather than inferred from unit or CI results.
