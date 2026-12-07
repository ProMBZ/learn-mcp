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

Implementation is built, typechecked and deployed. Client rendering remains to be verified manually.

| Check | Status |
| --- | --- |
| React widgets compiled to single-file HTML | Passed: orders, sales chart and order form bundles generated |
| TypeScript checks | Passed: Worker and widget typechecks |
| MCP Apps resource/tool linkage tests | Pending |
| Host-to-server form callback | Pending |
| OAuth/MCP endpoint | Passed: live `/mcp` returns the expected 401 challenge and metadata is available |
| Auth UI and logo | Passed: Step 08 white responsive auth UI and GearStock logo deployed |
| Claude rendering and theming | Pending manual verification |
| ChatGPT rendering and theming | Pending manual verification |

## Deployment note

The Worker is deployed as `learn-mcp-step-09` at the URL above. It uses its own D1, KV and Hyperdrive bindings. Hyperdrive query caching is disabled on the existing config `28784f80c1964d52a07685c98bcbe517`; no new Hyperdrive was created. The Cloudflare free-plan note from earlier steps still applies to older URLs.

## Cloudflare free-plan note

Some older step URLs may no longer respond because the Cloudflare free plan limits the account to 11 Workers. When newer Workers were deployed, older Workers were removed or replaced. Treat the live URL recorded in each current `NOTES.md` as authoritative; a missing older URL is an infrastructure-plan limitation, not a failed MCP implementation.

## Reflection

Complete after checking rendering and tool callbacks:

- What I learned:
- What was hard and how I got past it:
- What I will learn next on my own:
