Live MCP URL: https://learn-mcp-step-10.ai-coders.workers.dev/mcp

# Step 10: Skills over MCP

## Goal

Expose two reusable skills from the signed-in GearStock server: a shared monthly-sales-review workflow and a company-specific operating playbook generated from the active tenant's data.

## Implementation

- Worker: learn-mcp-step-10
- Shared skill: skills/monthly-sales-review/SKILL.md
- Dynamic tenant skill: company-playbook, generated from tenant_settings and tenant_skill_preferences
- Skills API: @modelcontextprotocol/server/ext/skills with a per-request SkillSource
- Cache: zero TTL and private scope; no cross-tenant shared cache
- Update tool: admin-only update_company_playbook
- Tenant identifier: derived from the verified context and hashed in the published skill URI; never accepted as tool input
- Storage: tenant_skill_preferences in Neon with forced RLS
- Existing Step 09 MCP Apps and sales tools remain available

## Build and run

    npm install
    npm run build:assets
    npm run typecheck
    npm test
    npm run dev

The build compiles React widgets and packages the shared Markdown skill into a generated TypeScript module. The tenant playbook is rendered from the active company's structured database fields at runtime.

## Database setup

This folder includes the Step 08 database migrations and seed scripts plus 006_skill_preferences.sql. Apply all six migrations to the shared and enterprise Neon databases. Keep the gearstock_app role least-privileged and row-level security enabled and forced.

## Client verification

In an MCP client that supports Skills over MCP, inspect the skills list and load monthly-sales-review. Then load company-playbook while connected to two different companies. The skill names remain stable; the company playbook URI and content must differ by selected tenant. Step 10 is an extension whose client support is still rolling out; Step 09's tools and widgets remain the fallback.

## Verification status

Implementation is built, typechecked and deployed. The live OAuth/MCP endpoint checks pass; the local Skills test harness still needs a local Hyperdrive/Postgres connection string.

| Check | Status |
| --- | --- |
| Shared skill build | Passed: monthly-sales-review skill generated |
| Tenant playbook generation | Deployed; requires authenticated client verification |
| Tenant isolation/cache checks | Pending |
| Neon migration and RLS check | Passed: 006_skill_preferences.sql applied; Hyperdrive caching disabled |
| npm install/typecheck/tests | Typecheck passed; targeted Skills test blocked by missing local Hyperdrive connection string |
| OAuth/MCP endpoint | Passed: live `/mcp` returns the expected 401 challenge and metadata is available |
| Auth UI and logo | Passed: white responsive auth/consent UI and GearStock logo deployed |
| Skills client verification | Pending |

## Deployment note

The Worker is deployed as `learn-mcp-step-10` at the URL above. It uses its own D1, KV and Hyperdrive bindings. Hyperdrive query caching is disabled on the existing config `03363c6e2cb24a8681e25b3678a4425a`; no new Hyperdrive was created. The local Skills test requires a local Postgres connection string for Cloudflare's test emulator and was not falsely marked as passed.

## Cloudflare free-plan note

Some older step URLs may no longer respond because the Cloudflare free plan limits the account to 11 Workers. When newer Workers were deployed, older Workers were removed or replaced. Treat the live URL recorded in each current `NOTES.md` as authoritative; a missing older URL is an infrastructure-plan limitation, not a failed MCP implementation.

## Reflection

Complete after comparing the same skill names under two different company connections:

- What I learned:
- What was hard and how I got past it:
- What I will learn next on my own:
