Live MCP URL: https://learn-mcp-step-04.ai-coders.workers.dev/mcp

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

The Worker is deployed and its OAuth discovery endpoints are live. The Better Auth D1 schema was reconciled to the installed adapter without deleting data. Claude and ChatGPT both completed the authenticated identity, private-note, company-member and OAuth-scope verification.

| Check | Status |
| --- | --- |
| GitHub files committed | Complete |
| D1 and KV created/configured | Complete |
| Better Auth schema generated/reviewed | Complete |
| D1 migrations applied | Complete |
| Secrets configured | Complete |
| npm install | Complete |
| npm run typecheck | Complete |
| npm test | Complete; 2 tests passed |
| OAuth discovery and CIMD | Complete; live metadata returns HTTP 200 |
| Sign-in and consent | Complete |
| Company selection and role re-check | Complete |
| Claude connection | Complete; screenshot captured |
| ChatGPT connection | Complete; screenshot captured |

The authorization experience uses the supplied GearStock team/package logo, a responsive white visual system, clearer permission review, accessible focus states, mobile layouts, workspace selection, password visibility control and explicit sign-in/create-account switching. The OAuth protocol and security checks remain unchanged.

## Live evidence

- Protected-resource metadata: `https://learn-mcp-step-04.ai-coders.workers.dev/.well-known/oauth-protected-resource`
- Authorization-server metadata: `https://learn-mcp-step-04.ai-coders.workers.dev/api/auth/.well-known/openid-configuration`
- JWKS: `https://learn-mcp-step-04.ai-coders.workers.dev/api/auth/jwks`
- Screenshots: `claude.png` and `chatgpt.png` capture successful authenticated verification.
- Evidence: both clients retrieved server-issued identity and company context without prompt-supplied user/company IDs. Claude confirmed the note list after KV propagation; ChatGPT confirmed creation, retrieval and company-member access.
- Project defence video: [Step 04 defence recording](https://drive.google.com/file/d/1qtecsJQWafiSk3sVR_YNT1s4pYs5CQQJ/view?usp=sharing)

## Cloudflare free-plan note

Some older step URLs may no longer respond because the Cloudflare free plan limits the account to 11 Workers. When newer Workers were deployed, older Workers were removed or replaced. Treat the live URL recorded in each current `NOTES.md` as authoritative; a missing older URL is an infrastructure-plan limitation, not a failed MCP implementation.

## Enterprise-Managed Authorization

SSO is a person signing in through a company's OIDC or SAML provider. Enterprise-Managed Authorization is different: a company IdP authorizes an MCP client for its workforce using an ID-JAG. This Worker does not claim to accept ID-JAGs. A future implementation must validate signature, issuer, audience, expiry and client binding, map the subject and verified email to a known user/company, then issue a GearStock resource-bound token. Build this only once Better Auth supports the extension.

## Reflection

Complete in your own words after all checks pass:

- What I learned:
- What was hard and how I got past it:
- What I will learn next on my own:
