# MCP Apps portability rules

- Use @modelcontextprotocol/ext-apps APIs. Do not use window.openai, Claude-specific postMessage formats or client detection.
- The server publishes views under ui:// resources and links them from tools using _meta.ui.resourceUri.
- The view receives the originating tool result through app.ontoolresult.
- UI actions call server tools with app.callServerTool.
- React widgets do not know Neon credentials, company IDs or user tokens.
- Theme variables have fallbacks for hosts that do not supply them.
- UI resources are presentation only. The server validates every value and resolves the tenant from the verified OAuth token.