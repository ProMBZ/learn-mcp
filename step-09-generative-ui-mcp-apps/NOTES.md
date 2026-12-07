Live MCP URL: pending deployment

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

Implementation committed; not yet installed, typechecked, built locally, tested, deployed or connected to clients.

| Check | Status |
| --- | --- |
| React widgets compiled to single-file HTML | Pending |
| TypeScript checks | Pending |
| MCP Apps resource/tool linkage tests | Pending |
| Host-to-server form callback | Pending |
| Claude rendering and theming | Pending |
| ChatGPT rendering and theming | Deferred |

## Cloudflare free-plan note

Some older step URLs may no longer respond because the Cloudflare free plan limits the account to 11 Workers. When newer Workers were deployed, older Workers were removed or replaced. Treat the live URL recorded in each current `NOTES.md` as authoritative; a missing older URL is an infrastructure-plan limitation, not a failed MCP implementation.

## Reflection

Complete after checking rendering and tool callbacks:

- What I learned:
- What was hard and how I got past it:
- What I will learn next on my own:
