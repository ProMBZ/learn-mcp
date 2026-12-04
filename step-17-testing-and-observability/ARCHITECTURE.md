# GearStock Step 17 architecture boundaries

## Ownership rules

| Boundary | Sole owner | Allowed callers | Enforced check |
|---|---|---|---|
| PostgreSQL connection, transaction and tenant set_config | src/db.ts | Tools and services through withTenantDatabase | Reject driver imports, Client construction, transaction SQL and set_config elsewhere |
| Tenant-scoped KV keys, Durable Object names and tenant envelopes | src/tenant.ts | Tools, queues, Workflows and DO callers | Reject duplicate helper declarations elsewhere |
| Model-facing tenant identity | Verified MCP route in src/index.ts | Server and service modules receive typed context | Reject orgId or userId fields in Zod tool inputs |
| Secrets and runtime bindings | Cloudflare Worker env bindings | Explicit modules that need the binding | Reject process.env in Worker source |
| Business-data output encoding | Tool/result boundary and React text rendering | Tool handlers and generated widgets | Reject raw HTML sinks in the React app |
| Mutations and confirmations | src/security.ts | Wrapped MCP tool callbacks | Scope, confirmation and role tests |
| Custom spans | src/observability.ts | Tools, DB, Queue, Workflow and DO code | Span result/error propagation tests |

## Data flow

The route verifies the OAuth access token's issuer, protected-resource audience and expiry, extracts user/company claims, and checks current membership. Tool callbacks re-check membership and current role immediately before executing. PostgreSQL access goes through one transaction helper, which selects the correct Hyperdrive binding and sets the tenant for that transaction. D1 stores auth, one-time confirmation state and metadata-only audit records. Durable Objects hold bounded strongly-consistent state. Queues handle retryable fan-out and independent import work. Workflows handle ordered report jobs.

Tools do not accept company or user IDs as authority from model-provided arguments. IDs used to locate records are always combined with the authenticated tenant in a tenant-scoped query and protected again by RLS.

## Import rules

- Application code may import withTenantDatabase; only src/db.ts may import pg or construct a Client.
- All business SQL runs inside withTenantDatabase, which sets app.tenant_id transaction-locally.
- Tenant helper function definitions belong only in src/tenant.ts.
- Worker source reads secrets from Cloudflare env bindings, never process.env.
- Tool input schemas never expose orgId or userId as caller-controlled authority.
- React widgets render business text as text nodes and do not use dangerouslySetInnerHTML, innerHTML or outerHTML.
- A role captured when a request/job started is not sufficient; re-check authority before consequential work.
- Logs and spans contain identifiers and operational metadata only. Never attach tokens, credentials, CSV text, prompts, customer/product text, emails or raw exception messages.

## Checker limitations

The shell checker catches direct textual violations in the source tree. It cannot reliably detect aliased/dynamic imports, indirect transaction wrappers, unsafe SQL assembled at runtime, semantic role mistakes, compromised dependencies, deployment misconfiguration or a tenant leak in a live database. Vitest, the two-company matrix, client checks and a security review remain required.
