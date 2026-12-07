# Step 01: Hello World MCP Server

Live MCP URL: https://learn-mcp-step-01.ai-coders.workers.dev/mcp
Health URL: https://learn-mcp-step-01.ai-coders.workers.dev/

## Goal

Deploy a minimal remote MCP server on Cloudflare Workers at `/mcp`, with two tools:

- `greet`: validates a required name and returns a greeting.
- `get_time`: returns the current time in UTC or a supplied IANA timezone.

The Worker also exposes a small GET health endpoint at `/`.

## Implementation

- Worker name: `learn-mcp-step-01`
- Runtime: Cloudflare Workers
- Cloudflare Agents SDK: `agents` 0.34.1
- MCP server SDK: `@modelcontextprotocol/server` 2.4.0
- MCP client SDK for integration tests: `@modelcontextprotocol/client` 2.4.0
- These MCP packages use the matching stable peer versions required by the installed Agents release.
- Handler: Cloudflare Agents SDK `createMcpHandler`
- Transport: stateless Streamable HTTP at `/mcp`
- Validation: Zod 4.6.x, passed as MCP SDK v2 input schema shapes
- Tests: Vitest with `@cloudflare/vitest-plugin`
- Concurrency check: 20 simultaneous `greet` tool calls through the real Worker entrypoint

The MCP handler is created once at module scope, while `createServer()` returns a fresh server for each request. No request-specific state is stored in module scope.

## Local commands

Run these commands from this directory:

```powershell
npm install
npm run typecheck
npm test
npm run dev
```

The local health endpoint is `http://localhost:8787/` and the MCP endpoint is `http://localhost:8787/mcp`.

Use the MCP Inspector to inspect the tools and call both `greet` and `get_time`.

## Deployment

After logging Wrangler into the learner's Cloudflare account:

```powershell
npx wrangler login
npm run deploy
```

Record the actual deployed URL here after Wrangler confirms the deployment:

- Live MCP URL: https://learn-mcp-step-01.ai-coders.workers.dev/mcp
- Health URL: https://learn-mcp-step-01.ai-coders.workers.dev/

Do not invent a `workers.dev` hostname before deployment.

## Client verification

- Claude Desktop / claude.ai: connected and verified. `greet("Muhammad")` returned `Hello, Muhammad! Welcome to Stockroom.`; `get_time("Asia/Karachi")` returned a valid Karachi time and UTC timestamp.
- ChatGPT: connected and verified. `greet("Muhammad")` returned `Hello, Muhammad! Welcome to Stockroom.`; `get_time("Asia/Karachi")` returned a valid Karachi time and UTC timestamp.
- Screenshot `claude.png`: committed evidence.
- Screenshot `chatgpt.png`: committed evidence.

## Verification status

The implementation was installed, checked locally, deployed to Cloudflare and verified through both supported chat clients.

| Check | Status |
| --- | --- |
| GitHub files committed | Complete |
| `npm install` | Passed |
| `npm run typecheck` | Passed |
| `npm test` | Passed |
| Cloudflare deployment | Passed |
| Claude connection | Passed: `greet` and `get_time` |
| ChatGPT connection | Passed: `greet` and `get_time` |

## Cloudflare free-plan note

Some older step URLs may no longer respond because the Cloudflare free plan limits the account to 11 Workers. When newer Workers were deployed, older Workers were removed or replaced. Treat the live URL recorded in each current `NOTES.md` as authoritative; a missing older URL is an infrastructure-plan limitation, not a failed MCP implementation.

## Reflection

Complete these in your own words after running and reviewing the implementation:

- What I learned:
- What was hard and how I got past it:
- What I will learn next on my own:
