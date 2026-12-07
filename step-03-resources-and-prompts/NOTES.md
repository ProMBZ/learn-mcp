Live MCP URL: https://learn-mcp-step-03.ai-coders.workers.dev/mcp
Health URL: https://learn-mcp-step-03.ai-coders.workers.dev/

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

- Claude web and ChatGPT connected successfully for the four notes tools. In the current hosted connector UIs, prompts and resources are discovered by the server but are not exposed as callable chat actions.
- MCP Inspector verified the deployed `summarize_notes` prompt and the `note://{id}` resource, including the Friday price list resource.
- `claude.png`: resource-read evidence from MCP Inspector.
- `claude-2.png`: prompt execution evidence from MCP Inspector.
- `chatgpt.png`: ChatGPT tool-connection evidence and its current prompt/resource support limitation.

## Verification status

The implementation was installed, checked locally, deployed to Cloudflare and verified through the hosted clients plus MCP Inspector for prompt/resource execution.

| Check | Status |
| --- | --- |
| GitHub files committed | Complete |
| KV namespace created and ID configured | Passed |
| \`npm install\` | Passed |
| \`npm run typecheck\` | Passed |
| \`npm test\` | Passed |
| MCP Inspector | Passed: prompt and resource |
| Cloudflare deployment | Passed |
| Claude connection | Passed for tools; prompt/resource verified in Inspector |
| ChatGPT connection | Passed for tools; prompt/resource limitation recorded |

## Cloudflare free-plan note

Some older step URLs may no longer respond because the Cloudflare free plan limits the account to 11 Workers. When newer Workers were deployed, older Workers were removed or replaced. Treat the live URL recorded in each current `NOTES.md` as authoritative; a missing older URL is an infrastructure-plan limitation, not a failed MCP implementation.

## Reflection

Complete in your own words after running and reviewing the implementation:

- What I learned:
- What was hard and how I got past it:
- What I will learn next on my own:
