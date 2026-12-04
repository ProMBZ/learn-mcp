Live MCP URL: pending deployment

# Step 04: OAuth and Better Auth

## Goal

Put GearStock notes behind OAuth. Every access token is bound to the selected company and each MCP request re-checks membership and role in D1.

## Implementation

- Worker: learn-mcp-step-04
- Auth database: Cloudflare D1 using Better Auth's native adapter
- OAuth: @better-auth/mcp mcp()
- Client identity: @better-auth/cimd using a pinned-IP Workers transport
- JWT signing: Better Auth jwt()
- Membership: organization plugin, with personal company creation on first signup
- Enterprise sign-in: @better-auth/sso, limited to owners/admins
- Note key: org:<orgId>:user:<userId>:note:<noteId>
- MCP: Cloudflare Agents stateless handler, legacy protocol rejected

## Required setup

Follow D1-SETUP.md. Create D1 and KV, update the binding IDs, generate and apply Better Auth's plugin schema, set BETTER_AUTH_SECRET and AUTH_BASE_URL, and set MCP_RESOURCE to the exact deployed /mcp URL.

## Run

\`\`\`powershell
npm install
npm run typecheck
npm test
npm run dev
\`\`\`

Local health: http://localhost:8787/
MCP: http://localhost:8787/mcp

## Verification status

Implementation committed; not yet installed, typechecked, tested, deployed or connected to a client. This is high-risk authentication code. Do not deploy until migrations, sign-in, consent, company selection, token audience, membership revocation and CIMD transport tests pass.

| Check | Status |
| --- | --- |
| GitHub files committed | Complete |
| D1 and KV created/configured | Pending |
| Better Auth schema generated/reviewed | Pending |
| D1 migrations applied | Pending |
| Secrets configured | Pending |
| npm install | Pending |
| npm run typecheck | Pending |
| npm test | Pending |
| OAuth discovery and CIMD | Pending |
| Sign-in and consent | Pending |
| Company selection and role re-check | Pending |
| Claude connection | Pending |
| ChatGPT connection | Pending |

## Enterprise-Managed Authorization

SSO is a person signing in through a company's OIDC or SAML provider. Enterprise-Managed Authorization is different: a company IdP authorizes an MCP client for its workforce using an ID-JAG. This Worker does not claim to accept ID-JAGs. A future implementation must validate signature, issuer, audience, expiry and client binding, map the subject and verified email to a known user/company, then issue a GearStock resource-bound token. Build this only once Better Auth supports the extension.

## Reflection

Complete in your own words after all checks pass:

- What I learned:
- What was hard and how I got past it:
- What I will learn next on my own: