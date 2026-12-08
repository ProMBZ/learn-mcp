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

- Claude and ChatGPT live MCP verification: passed.
- Final fallback lifecycle: 9/9 checks passed.
- One order was created with `cust-001` and `prod-002`; the returned `order.created` event matched the new order ID exactly.
- Fallback `list_recent_events` returned two company-scoped events, including the newly created event.
- Native Events polling and webhook delivery were not exposed by the tested clients; the fallback path was verified instead.
- Screenshots: `claude.png` and `chatgpt.png`.
- Defence video: https://drive.google.com/file/d/1-oo-yo09SpvOCKTwI3lDSZ5ibAEr4RVL/view?usp=sharing
- The video demonstrates the event lifecycle, tenant-scoped handling, and the implemented event/outbox change.

## Final verification

- Authenticated company context: passed.
- Customer and product IDs: passed.
- Order creation: passed.
- Event generation: passed.
- Fallback event retrieval: passed.
- Order/event ID correlation: passed.
- No manually supplied company ID: passed.
- No execution errors: passed.
- Cross-company isolation, native polling, webhook delivery, and transactional atomicity remain independent follow-up tests.

## Reflection

- What I learned:
- What was hard and how I got past it:
- What I will learn next on my own:
