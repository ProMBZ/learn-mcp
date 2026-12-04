# Step 04 security review notes

- Access tokens are verified by requireMcpAuth for signature, issuer, audience and expiry; the route requires mcp:read.
- The JWT plugin's /token route is disabled and session JWTs are not placed in a response header.
- The company ID comes from a signed namespaced access-token claim; user ID comes from verified sub. No MCP tool accepts a user or company ID.
- Membership and role are re-read from D1 on every MCP request, so removal or demotion takes effect immediately.
- KV note keys include both company ID and user ID.
- CIMD requires credential-free HTTPS, fixed DoH resolution, public A records, connection to the vetted IP, hostname-verified TLS, GET/HEAD, a response-size cap and redirect rejection.
- The consent screen verifies the signed OAuth query and shows the client metadata host and redirect destination. Client names remain unverified claims.
- Better Auth secrets stay in .dev.vars or Wrangler secrets.
- Cloudflare Agents validates Host and Origin. Do not add wildcard CORS around the handler.
- SSO proves a person's identity; GearStock still checks current company membership and role.
- Known CIMD limitation: public IPv4 metadata origins only. IPv6-only hosts are rejected rather than reached through an unsafe fallback.