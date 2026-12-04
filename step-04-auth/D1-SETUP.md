# Step 04: D1 and Better Auth setup

The Worker uses Better Auth 1.7.29 and native Cloudflare D1 support. The MCP plugin supplies the OAuth provider; do not add a second oauthProvider() plugin.

## Create the database

Run from this directory:

\`\`\`powershell
npx wrangler d1 create gearstock-auth-step-04
\`\`\`

Put the returned database ID into the AUTH_DB binding in wrangler.jsonc. Create a separate Workers KV namespace for NOTES and put its ID in the KV binding.

## Generate the exact plugin schema

After installing dependencies and configuring Wrangler, generate the database schema from the enabled plugins:

\`\`\`powershell
npm install
npx auth generate
\`\`\`

Review the generated migration. It must include Better Auth users, sessions, accounts and verification; organization, member, invitation and SSO tables; and the OAuth tables oauthClient, oauthAccessToken, oauthRefreshToken, oauthConsent, oauthClientAssertion, oauthResource and oauthClientResource. Keep the generated SQL under migrations/ and apply it:

\`\`\`powershell
npx wrangler d1 migrations apply AUTH_DB --local
npx wrangler d1 migrations apply AUTH_DB --remote
\`\`\`

Do not hand-write a partial substitute for Better Auth's generated schema.

## Secrets and local variables

Create a local .dev.vars file (git-ignored) containing BETTER_AUTH_SECRET (at least 32 random characters) and AUTH_BASE_URL=http://localhost:8787. For deployment, set them with wrangler secret put. Set MCP_RESOURCE to the exact HTTPS /mcp URL for the deployed Worker. The placeholder in wrangler.jsonc intentionally prevents deployment with an incorrect OAuth audience.

## CIMD network boundary

src/cimd-fetch.ts resolves A records through a fixed DNS-over-HTTPS endpoint, rejects non-public IPv4 ranges, connects to a vetted IP literal and validates TLS against the original hostname. It limits response size and refuses redirects. It intentionally fails closed for IPv6-only metadata hosts. Do not replace it with a DNS check followed by ordinary fetch(), which resolves the hostname a second time and remains vulnerable to DNS rebinding. Review the socket TLS API against the current Workers runtime before production use.