# Step 07 security review

- User ID and org ID come from verified JWT claims.
- Membership and current role are checked in D1 on every MCP request.
- Tier is read from a D1-controlled registry; missing means shared.
- The tenant tier selects a Hyperdrive binding, never a caller-provided database or org parameter.
- Both database tiers use the same migrations and forced RLS policies.
- Every database transaction sets the tenant ID transaction-locally.
- KV settings keys are prefixed with the org ID and are not used for authorization.
- Invitation tokens are random, SHA-256 hashed in D1, expire after seven days and are one-time. Acceptance requires a Better Auth session and matching verified email.
- Invite creation and member removal are admin-only; invites can only grant member role. Owners and the caller cannot be removed by the removal tool.
- No code logs access tokens, invitation tokens or secrets.