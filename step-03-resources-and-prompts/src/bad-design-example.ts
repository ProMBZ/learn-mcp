import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

/**
 * Deliberately poor design for comparison only.
 *
 * This function is not called by the production server. It demonstrates
 * why one vague tool with optional fields is harder for a model to select
 * and easier to misuse than separate, purpose-built tools.
 */
export function registerBadlyDesignedExample(server: McpServer): void {
  server.registerTool(
    "notes",
    {
      description: "Handle notes and other stuff.",
      inputSchema: z.object({
        action: z.string().optional(),
        id: z.string().optional(),
        title: z.string().optional(),
        body: z.string().optional(),
        data: z.any().optional(),
      }),
    },
    async ({ action, id, title, body }) => ({
      content: [
        {
          type: "text",
          text:
            "This is an intentionally vague example only. action=" +
            String(action) +
            ", id=" +
            String(id) +
            ", title=" +
            String(title) +
            ", body=" +
            String(body),
        },
      ],
    }),
  );
}