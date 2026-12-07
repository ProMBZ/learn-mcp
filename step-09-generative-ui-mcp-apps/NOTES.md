Live MCP URL: https://learn-mcp-step-09.ai-coders.workers.dev/mcp

# Step 09: Generative UI with MCP Apps

## Goal

Let the model choose a fixed GearStock view based on user intent: an orders table, a sales chart or an order-entry form. Widgets communicate with the server through the standard MCP Apps host bridge.

## Implementation

- Worker: learn-mcp-step-09
- UI: React and TypeScript
- Bundler: Vite and vite-plugin-singlefile
- Runtime protocol: @modelcontextprotocol/ext-apps
- Resources: ui://gearstock/orders.html, ui://gearstock/sales-chart.html and ui://gearstock/order-form.html
- Linked tools: list_orders, get_sales_summary and open_order_form
- Order submission: the form calls create_order through app.callServerTool
- Theme: host-provided CSS variables with safe fallbacks; no client-specific API

## Build and run

    npm install
    npm run build:widgets
    npm run typecheck
    npm test
    npm run dev

The build compiles each React page into a self-contained HTML document, then embeds the HTML in src/generated/widgets.ts. The Worker serves these documents without Node filesystem APIs.

## Deployment

Run npm run deploy. It builds the widgets before Wrangler bundles the Worker. Configure D1, settings KV, shared and enterprise Hyperdrive, and Workers AI bindings copied from Step 08. Set MCP_RESOURCE to this worker's exact HTTPS /mcp URL.

## Verification status

Implementation is built, typechecked, deployed and manually verified in the connected MCP clients.

| Check | Status |
| --- | --- |
| React widgets compiled to single-file HTML | Passed: orders, sales chart and order form bundles generated |
| TypeScript checks | Passed: Worker and widget typechecks |
| MCP Apps resource/tool linkage tests | Passed manually: all three tools displayed their intended widgets |
| Host-to-server form callback | Pending: form opened successfully but no order was submitted |
| OAuth/MCP endpoint | Passed: live `/mcp` returns the expected 401 challenge and metadata is available |
| Auth UI and logo | Passed: Step 08 white responsive auth UI and GearStock logo deployed |
| Claude rendering and theming | Passed: screenshot saved as `claude.png` |
| ChatGPT rendering and theming | Passed: screenshot saved as `chatgpt.png` |

## Verification run

- `list_orders`: widget displayed successfully; 0 orders returned.
- `get_sales_summary` with monthly grouping: chart displayed successfully; 0 rows returned.
- `open_order_form`: interactive order-entry form opened successfully; no order was submitted, so no database write was performed.
- OAuth selected the company context; no company ID was supplied manually.
- Empty results are recorded honestly; populated-table and populated-chart behavior still requires seeded business records or one completed test order.

## Deployment note

The Worker is deployed as `learn-mcp-step-09` at the URL above. It uses its own D1, KV and Hyperdrive bindings. Hyperdrive query caching is disabled on the existing config `28784f80c1964d52a07685c98bcbe517`; no new Hyperdrive was created. The Cloudflare free-plan note from earlier steps still applies to older URLs.

## Cloudflare free-plan note

Some older step URLs may no longer respond because the Cloudflare free plan limits the account to 11 Workers. When newer Workers were deployed, older Workers were removed or replaced. Treat the live URL recorded in each current `NOTES.md` as authoritative; a missing older URL is an infrastructure-plan limitation, not a failed MCP implementation.

## Reflection

Complete after checking rendering and tool callbacks:

- What I learned: MCP Apps lets the model choose a focused React table, chart or form while keeping the server tools as the source of truth.
- What was hard and how I got past it: The first Step 09 surface used an older auth page, so I carried forward the tested white OAuth UI and fixed discovery before deploying.
- What I will learn next on my own: How to seed a small tenant-scoped dataset and verify a complete form-to-database callback.
