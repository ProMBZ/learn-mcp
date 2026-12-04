import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";
import {
  createNote,
  deleteNote,
  getNote,
  listNotesPage,
  noteSchema,
} from "./notes";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown storage error.";
}

export function createServer(): McpServer {
  const server = new McpServer({
    name: "gearstock-shop-notes",
    version: "1.0.0",
  });

  server.registerTool(
    "list_notes",
    {
      title: "List shop notes",
      description:
        "Find recent shop notes. Use this when the user asks what customer, vehicle, parts, supplier, or follow-up notes are on file. Results are paginated; use the returned cursor to continue.",
      inputSchema: z.object({
        cursor: z.string().optional().describe("Cursor from the previous page."),
        limit: z.number().int().min(1).max(50).optional().describe("Page size, 20 by default."),
      }),
      outputSchema: z.object({
        notes: z.array(noteSchema),
        nextCursor: z.string().nullable(),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ cursor, limit }) => {
      try {
        const result = await listNotesPage(cursor, limit ?? 20);
        return {
          content: [
            {
              type: "text",
              text: result.notes.length
                ? "Found " + result.notes.length + " shop note(s)."
                : "No shop notes were found on this page.",
            },
          ],
          structuredContent: result,
        };
      } catch (error) {
        return {
          isError: true,
          content: [{ type: "text", text: "Could not list shop notes: " + errorMessage(error) }],
          structuredContent: { notes: [], nextCursor: null },
        };
      }
    },
  );

  server.registerTool(
    "get_note",
    {
      title: "Get one shop note",
      description:
        "Read one exact shop note by its ID. Use this after list_notes has returned the ID, or when the user supplies a note ID.",
      inputSchema: z.object({
        id: z.string().uuid().describe("The UUID of the note to retrieve."),
      }),
      outputSchema: z.object({ note: noteSchema.nullable() }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ id }) => {
      try {
        const note = await getNote(id);
        if (!note) {
          return {
            isError: true,
            content: [{ type: "text", text: "No shop note exists with ID " + id + ". Call list_notes to find an available note." }],
            structuredContent: { note: null },
          };
        }
        return {
          content: [{ type: "text", text: "Retrieved shop note: " + note.title }],
          structuredContent: { note },
        };
      } catch (error) {
        return {
          isError: true,
          content: [{ type: "text", text: "Could not retrieve shop note: " + errorMessage(error) }],
          structuredContent: { note: null },
        };
      }
    },
  );

  server.registerTool(
    "create_note",
    {
      title: "Create a shop note",
      description:
        "Save a durable note about a customer, vehicle, repair, parts request, supplier, or follow-up. Use this when the user explicitly asks to remember or record information. Do not invent details the user did not provide.",
      inputSchema: z.object({
        title: z.string().trim().min(1).max(120).describe("A short, searchable note title."),
        body: z.string().trim().min(1).max(5_000).describe("The note content, preserving the user's facts."),
        tag: z.string().trim().min(1).max(40).optional().describe("Optional category such as customer, vehicle, parts, supplier, or follow-up."),
      }),
      outputSchema: z.object({ note: noteSchema.nullable() }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ title, body, tag }) => {
      try {
        const note = await createNote({ title, body, tag });
        return {
          content: [{ type: "text", text: "Saved shop note " + note.id + ": " + note.title }],
          structuredContent: { note },
        };
      } catch (error) {
        return {
          isError: true,
          content: [{ type: "text", text: "Could not save shop note: " + errorMessage(error) }],
          structuredContent: { note: null },
        };
      }
    },
  );

  server.registerTool(
    "delete_note",
    {
      title: "Delete a shop note",
      description:
        "Permanently delete one exact shop note by ID. Use only when the user clearly asks to delete that note; confirm which note first if the target is ambiguous.",
      inputSchema: z.object({
        id: z.string().uuid().describe("The UUID of the note the user asked to delete."),
      }),
      outputSchema: z.object({
        deleted: z.boolean(),
        id: z.string().uuid(),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ id }) => {
      try {
        const deleted = await deleteNote(id);
        if (!deleted) {
          return {
            isError: true,
            content: [{ type: "text", text: "No shop note exists with ID " + id + "; nothing was deleted." }],
            structuredContent: { deleted: false, id },
          };
        }
        return {
          content: [{ type: "text", text: "Deleted shop note " + id + "." }],
          structuredContent: { deleted: true, id },
        };
      } catch (error) {
        return {
          isError: true,
          content: [{ type: "text", text: "Could not delete shop note: " + errorMessage(error) }],
          structuredContent: { deleted: false, id },
        };
      }
    },
  );

  return server;
}

const mcpHandler = createMcpHandler(createServer);

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(request.url);
    if (url.pathname === "/" && request.method === "GET") {
      return Response.json({
        service: "GearStock Shop Notes MCP",
        status: "ok",
        mcpEndpoint: "/mcp",
      });
    }
    return mcpHandler(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;