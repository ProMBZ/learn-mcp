Live MCP URL: https://learn-mcp-step-15.muhammad-dev.workers.dev/mcp

# Step 15: Events deployment notes

## Deployment

- Worker: `learn-mcp-step-15`
- Cloudflare account: `63359599463c0199c053fe909b106336`
- D1 auth database: `gearstock-auth-step-15` (`66dcb5bc-1cfc-4ecf-a410-99b4e72dd218`)
- Settings KV namespace: `875756d45c994f8783706ee5e6f428a3`
- Shared Neon branch: `step-15` (`br-fragrant-wave-biozrltc`)
- Enterprise Neon branch: `step-15-enterprise` (`br-red-boat-bieah6bo`)
- Shared Hyperdrive: `ac815787d2354140b220fdbaba780430`
- Enterprise Hyperdrive: `ba76ece1595b4549b55b6cf75eae1d52`
- Hyperdrive response caching: disabled
- Event queue: `learn-mcp-step-15-events-dispatch`
- Event dead-letter queue: `learn-mcp-step-15-events-dlq`
- Authorization UI and CIMD flow: carried forward from verified Step 14
- Password policy: five-character minimum enforced by Better Auth and the UI

## Verification

- Typecheck and widget builds: passed.
- Targeted Events tests: passed, 3 test files and 9 tests.
- Public root endpoint: passed.
- Protected-resource OAuth metadata: passed.
- OAuth authorization redirect: passed.
- Logo asset: passed.
- Unauthenticated `/mcp` method response: passed.
- Neon migration `011_events_outbox.sql`: applied to shared and enterprise branches.
- Demo catalogue, customer, sample sales orders, and policy rows seeded into the authenticated shared company for live event verification.

## Client evidence

- Claude and ChatGPT live MCP verification: pending.
- Add `claude.png` and `chatgpt.png` after testing.
- Step 15 requires a project defence video of up to five minutes. Record one end-to-end event flow, one tenant-isolation decision, and one meaningful change you made; add the link here after recording.

## Reflection

- What I learned:
- What was hard and how I got past it:
- What I will learn next on my own:
