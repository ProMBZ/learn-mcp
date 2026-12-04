import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";

/**
 * Build a fresh MCP server for each request.
 *
 * The Worker and handler are stateless. Do not move the McpServer instance
 * into module scope: only the handler belongs there.
 */
export function createServer(): McpServer {
  const server = new McpServer({
    name: "stockroom-hello-world",
    version: "1.0.0",
  });

  server.registerTool(
    "greet",
    {
      title: "Greet someone",
      description:
        "Return a friendly greeting for the supplied person's name. Use this when someone asks the server to greet a person.",
      inputSchema: z.object({
        name: z.string().trim().min(1).max(100),
      }),
    },
    async ({ name }) => ({
      content: [
        {
          type: "text",
          text: `Hello, ${name}! Welcome to Stockroom.`,
        },
      ],
    }),
  );

  server.registerTool(
    "get_time",
    {
      title: "Get the current time",
      description:
        "Return the current date and time. An optional IANA timezone such as UTC or Asia/Karachi may be supplied; UTC is the default.",
      inputSchema: z.object({
        timezone: z.string().trim().min(1).max(100).optional(),
      }),
    },
    async ({ timezone }) => {
      const requestedTimeZone = timezone ?? "UTC";
      const now = new Date();

      try {
        const formatted = new Intl.DateTimeFormat("en-US", {
          dateStyle: "full",
          timeStyle: "long",
          timeZone: requestedTimeZone,
        }).format(now);

        return {
          content: [
            {
              type: "text",
              text: [
                `Current time in ${requestedTimeZone}: ${formatted}`,
                `UTC timestamp: ${now.toISOString()}`,
              ].join("\n"),
            },
          ],
        };
      } catch {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `Invalid IANA timezone "${requestedTimeZone}". Try a value such as "UTC" or "Asia/Karachi".`,
            },
          ],
        };
      }
    },
  );

  return server;
}

// The handler is created once at module scope. It creates a fresh MCP server
// through createServer() for every incoming request.
const mcpHandler = createMcpHandler(createServer);

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname === "/" && request.method === "GET") {
      return Response.json({
        service: "Stockroom Hello World MCP",
        status: "ok",
        mcpEndpoint: "/mcp",
      });
    }

    return mcpHandler(request, env, ctx);
  },
} satisfies ExportedHandler;
