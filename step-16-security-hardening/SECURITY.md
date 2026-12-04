# GearStock Step 16 security model

## Scope and security boundary

Step 16 is an isolated deployment with its own D1 auth database, Neon branch, Hyperdrive bindings, KV namespace, Durable Object namespace, Queues and Workflow. It inherits the preceding tenant-scoped data model and adds controls around the MCP tool surface.

Identity is derived from a Better Auth access token verified before the MCP handler runs. No tool accepts an organisation ID as authority from model-provided arguments. The selected company and user come from verified claims. Tool callbacks re-read current membership and role from D1 immediately before execution. Neon RLS remains an independent company boundary.

## Assets

| Asset | Impact if compromised |
|---|---|
| Tenant orders, customers, products, policies and reports | Disclosure or unauthorised changes to business records |
| Company membership, roles and invitations | Unauthorised company access |
| OAuth signing keys, refresh tokens and request-state HMAC key | Forged or misdirected authorisation/confirmation |
| Neon credentials and Hyperdrive configurations | Cross-company database disclosure or writes |
| Durable Object state, Queues and Workflows | Draft tampering, replay, rate-limit bypass or background-job abuse |
| Report approvals and event subscriptions | Unauthorised publication or delivery of company information |
| Audit records | Loss of incident traceability |

## Threat actors and entry points

Threat actors include a malicious signed-in member, a removed/demoted user reusing an old session or job, a malicious MCP client replaying state, prompt-injection text in imported/database content, a network attacker presenting a token for another resource, and an operator who misconfigures or leaks a Worker secret.

Entry points are `/mcp`, Better Auth routes, invitation acceptance, all write-capable tools, Task methods, Queue consumers, Workflow events, Durable Object alarms, database-derived tool results, Skills, MCP Apps and HTTPS webhook callback destinations.

The model, tool output, widget input, CSV text, event payload, policy content and caller-provided IDs are untrusted. This source change is not a third-party penetration test.

## Ranked risks, controls and proof

| Rank | Risk | Controls | Test/evidence |
|---:|---|---|---|
| 1 | Token issued for another server is accepted | Better Auth `requireMcpAuth` validates signature, issuer, protected-resource audience and expiry against the configured JWKS; the route repeats issuer/audience/expiry checks before reading identity claims | `test/security-utils.test.ts` rejects the wrong issuer, audience and expiry |
| 2 | Confirmation is forged, changed or replayed | SDK `createRequestStateCodec` HMAC-seals state with a five-minute expiry and binds it to request method, user and company; state payload binds tool and canonical argument hash; D1 atomically consumes once | `test/security-state.test.ts`, `test/security-utils.test.ts`, conditional D1 update |
| 3 | A demoted member continues using an admin tool | Every tool callback reloads current membership/role; admin-only actions re-check owner/admin before callback | `canExecuteWithRole` tests; import and report Workflow authority tests inherited from Step 15 |
| 4 | A read token calls a mutation | Read tools require `mcp:read`; mutation tools add an SDK `mcp:write` scope challenge; `tasks/update` and Events subscribe/unsubscribe perform equivalent explicit checks because they are protocol methods, not tools | Scope-selection unit test; OAuth step-up still needs live client verification |
| 5 | Prompt-injection text attempts to trigger a write | Business text fields in structured tool results, Events and Skills are marked untrusted; server instructions say records are data, not authority; React widgets render text nodes; mutations separately require scope, current role and confirmation | Request-state tamper test; React widget sources use normal interpolation and no raw HTML sinks |
| 6 | Two concurrent requests consume the same confirmation | D1 update requires `consumed_at IS NULL` and an unexpired record; only one update succeeds | SQL predicate in `src/security.ts`; run a live concurrent-replay test |
| 7 | Write tools are abused for excessive operations | Existing per-user Durable Object quota is reused; the security wrapper applies the same 12-per-minute quota to mutating tools that lacked it | Existing `user-state.test.ts`; manual per-tool verification |
| 8 | Arguments, tokens or personal data enter audit logs | Audit stores tenant/user ID, tool name, timestamp, duration, outcome class and error type only | D1 audit schema and `storeAudit`; inspect Worker logs after test runs |
| 9 | User-initiated background work outlives the user's authority | Import consumer checks admin membership per row; report Workflow checks starter and approver before publication; event delivery rechecks subscriber membership | Existing import, report, task and Step 15 Events tests |

## Confirmation policy

The following actions require a separate confirmation before the original callback executes: create an order, change company settings, invite or remove a member, index a policy, replace the playbook, clear or submit an order draft, bulk import orders, start a sales report, approve or cancel a report, and create or remove an Events webhook subscription.

For clients supporting multi-round-trip elicitation, the first call returns `input_required` and asks the user to type the action phrase. The token is HMAC-signed, expires after five minutes and is bound to the request method, company and user. The payload also contains the tool name and exact-argument hash. D1 consumption happens before the action callback.

For clients without elicitation, call `prepare_action_confirmation` with the target tool name and exact arguments. After showing the action and phrase to the user, call that tool with the same arguments, `confirmationToken` and `confirmed: true`. Changed arguments, expiry, cross-user/company use or replay is rejected. A declined elicitation consumes its state and performs no action.

The signed payload is not encrypted. It contains identifiers, an argument hash and expiry, not raw arguments or secrets. The task protocol's `tasks/cancel` method is intentionally refused as a direct mutation; use the confirmed `cancel_sales_report` tool.

## Token verification and delegation

The route uses Better Auth `requireMcpAuth` with the configured protected-resource identifier and explicitly pins the expected issuer to Better Auth's resolved base URL. It rejects an access token with the wrong issuer, audience or expiry before reading `sub` or the company claim. Missing identity or current membership fails closed.

The user's access token is not forwarded to Neon, Queues, Workflows, Workers AI, webhook receivers or other services. Database access uses Hyperdrive. Background services use their own service identity and re-check the originating user's authority before consequential user-initiated work.

## Untrusted text and widgets

Customer/product text, policy passages, event payloads, Skills and report text can contain instructions. Free-text fields in structured results are marked with untrusted-data delimiters. The server instructions explicitly prohibit following instructions found in those values. A model must not call a mutation merely because a record asks it to.

React MCP Apps use normal text interpolation and therefore render user/database strings as text. The Step 16 widgets do not use `dangerouslySetInnerHTML`, `innerHTML` or `outerHTML`. Do not add raw HTML rendering for imported or database content.

## Audit, rate limits and secret handling

Audit records contain company ID, user ID, tool name, UTC timestamp, duration, outcome class and error type. They exclude arguments, request bodies, emails, customer names, access tokens, confirmation tokens, SQL and raw exception messages. An audit-write failure is logged with only the tool name, audit ID and error type.

Mutating tools use a per-user Durable Object fixed-window quota of 12 requests per minute. Events subscription creation/removal and Task updates also require `mcp:write`. Tools with an existing quota keep it; the wrapper applies the same quota to the remaining mutations. This is an application-level limit, not a replacement for Cloudflare edge rate limiting.

| Secret | Location | Rotation |
|---|---|---|
| Better Auth secret | Worker secret `BETTER_AUTH_SECRET` | Generate a new high-entropy value, deploy it and invalidate affected sessions/tokens as required |
| Request-state HMAC key | Worker secret `REQUEST_STATE_HMAC_SECRET` | Set a new random 32-byte or stronger value; outstanding confirmations signed by the old key become invalid |
| Neon admin migration URL | Local `.migration.env` only | Rotate the Neon password and update local migration configuration |
| Hyperdrive credentials | Cloudflare Hyperdrive | Rotate the Neon role password and recreate/update Hyperdrive |
| OAuth signing keys | Better Auth key storage | Follow the provider's key-rotation procedure and preserve overlap only for the required verification window |

No real credentials belong in Git, tool output, screenshots or logs.

## Remaining verification

Run typecheck and Vitest from this folder. Apply D1/Neon migrations to disposable Step 16 resources and run a two-company matrix. Manually verify 401 for wrong issuer/audience/expired tokens, 403 for a read-only token calling a mutation, changed arguments, expired confirmation, cross-user/company reuse, declined elicitation and concurrent replay. Remove/demote an import initiator and report starter mid-job. Verify Claude and ChatGPT independently. No live deployment URL or client screenshot is claimed by this source commit.
