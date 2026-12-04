# Step 01: Hello World MCP Server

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

- Live MCP URL: pending deployment
- Health URL: pending deployment

Do not invent a `workers.dev` hostname before deployment.

## Client verification

- Claude Desktop / claude.ai: pending live deployment and connector setup.
- ChatGPT: intentionally deferred until the server is built and verified in Claude; complete before the final hackathon submission if access is available.
- Screenshot `claude.png`: pending.
- Screenshot `chatgpt.png`: pending.

## Verification status

This commit contains the implementation and test suite. It has **not** yet been installed, executed, typechecked, deployed or connected to an AI client in the learner's environment. Those checks must be completed locally; do not treat the existence of these files as proof that they pass.

| Check | Status |
| --- | --- |
| GitHub files committed | Complete |
| `npm install` | Pending local execution |
| `npm run typecheck` | Pending local execution |
| `npm test` | Pending local execution |
| MCP Inspector | Pending |
| Cloudflare deployment | Pending |
| Claude connection | Pending |
| ChatGPT connection | Deferred |

## Reflection

Complete these in your own words after running and reviewing the implementation:

- What I learned:
- What was hard and how I got past it:
- What I will learn next on my own:
