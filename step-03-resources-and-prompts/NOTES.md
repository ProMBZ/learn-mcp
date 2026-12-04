Live MCP URL: pending deployment

# Step 03: Resources and Prompts

## Goal

Extend the shop-notes server with one resource template, \`note://{id}\`, and one human-selected prompt, \`summarize_notes\`. The four notes tools remain available.

## Implementation

- Worker: \`learn-mcp-step-03\`
- KV binding: \`NOTES\` in a separate namespace from Step 02
- Resource template: \`note://{id}\`; resource list entries are generated from saved notes
- Prompt: \`summarize_notes\`, with an optional tag filter
- Resource-list notifications: sent when a note is created or deleted
- Untrusted data: note content is explicitly marked as data, not instructions, in resource and prompt content

## One-time Cloudflare setup

Create a new namespace for this step:

\`\`\`powershell
npx wrangler kv namespace create NOTES_STEP_03
\`\`\`

Copy the namespace ID from Wrangler's output into \`wrangler.jsonc\`, replacing the all-zero placeholder. Keep this namespace separate from Step 02 so each Worker remains independently deployable.

## Local verification

Run from this directory:

\`\`\`powershell
npm install
npm run typecheck
npm test
npm run dev
\`\`\`

The local health URL is \`http://localhost:8787/\`; the MCP endpoint is \`http://localhost:8787/mcp\`.

## Deployment

After replacing the namespace ID and logging in to Wrangler:

\`\`\`powershell
npx wrangler login
npm run deploy
\`\`\`

Record the exact \`/mcp\` URL printed by Wrangler here. It is intentionally not guessed.

## Client verification

- Claude Desktop / claude.ai: pending deployment and connector setup.
- ChatGPT: deferred until the core steps are verified in Claude.
- Screenshots: pending.

## Verification status

Implementation committed; it has not yet been installed, typechecked, tested, deployed or connected to a client in the learner's environment.

| Check | Status |
| --- | --- |
| GitHub files committed | Complete |
| KV namespace created and ID configured | Pending |
| \`npm install\` | Pending |
| \`npm run typecheck\` | Pending |
| \`npm test\` | Pending |
| MCP Inspector | Pending |
| Cloudflare deployment | Pending |
| Claude connection | Pending |
| ChatGPT connection | Deferred |

## Reflection

Complete in your own words after running and reviewing the implementation:

- What I learned:
- What was hard and how I got past it:
- What I will learn next on my own: