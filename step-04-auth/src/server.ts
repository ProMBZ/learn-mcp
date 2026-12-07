import { McpServer } from "@modelcontextprotocol/server";
import { getMcpAuthContext } from "agents/mcp/server";
import { z } from "zod";
import { createNote, deleteNote, getNote, listCompanyMembers, listNotes, NOTE_SCHEMA } from "./notes";
import type { AuthenticatedUser } from "./types";

function currentUser(): AuthenticatedUser {
  const props = getMcpAuthContext()?.props as AuthenticatedUser | undefined;
  if (!props?.userId || !props.orgId) throw new Error("Missing authenticated company context.");
  return props;
}
function failure(message: string, structuredContent?: Record<string, unknown>) {
  return {
    isError: true,
    content: [{ type: "text" as const, text: message }],
    ...(structuredContent ? { structuredContent } : {}),
  };
}
export function createServer(): McpServer {
  const server = new McpServer({ name: "gearstock-authenticated-notes", version: "1.0.0" });

  server.registerTool("list_notes", {
    title: "List my shop notes",
    description: "List the signed-in user's own saved customer, vehicle, repair, parts, supplier and follow-up notes. Other users' notes are never included.",
    inputSchema: z.object({ cursor: z.string().optional(), limit: z.number().int().min(1).max(50).optional() }),
    outputSchema: z.object({ notes: z.array(NOTE_SCHEMA), nextCursor: z.string().nullable() }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ cursor, limit }) => {
    try {
      const result = await listNotes(currentUser(), cursor, limit ?? 20);
      const summary = result.notes.map((note) => `${note.title} (${note.id})${note.tag ? ` [${note.tag}]` : ""}`).join("; ");
      const consistency = result.notes.length === 0 ? " KV list results may lag briefly after a write; use get_note with the returned ID for immediate verification." : "";
      return { content: [{ type: "text", text: "Found " + result.notes.length + " note(s) belonging to your account." + (summary ? " " + summary + "." : "") + consistency }], structuredContent: result };
    } catch (error) {
      return failure("Could not list your notes: " + (error instanceof Error ? error.message : "unknown error"), { notes: [], nextCursor: null });
    }
  });

  server.registerTool("get_note", {
    title: "Get my shop note",
    description: "Retrieve one of your own notes by UUID. Call list_notes first when the user has not supplied a note ID.",
    inputSchema: z.object({ id: z.string().uuid() }),
    outputSchema: z.object({ note: NOTE_SCHEMA.nullable() }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ id }) => {
    try {
      const note = await getNote(currentUser(), id);
      if (!note) return failure("That note does not exist in your account. It may belong to another user or company.", { note: null });
      return { content: [{ type: "text", text: "Retrieved " + note.title }], structuredContent: { note } };
    } catch (error) {
      return failure("Could not retrieve the note: " + (error instanceof Error ? error.message : "unknown error"), { note: null });
    }
  });

  server.registerTool("create_note", {
    title: "Create my shop note",
    description: "Save a note in the signed-in user's own private note space. Use only when the user explicitly asks to record or remember facts.",
    inputSchema: z.object({
      title: z.string().trim().min(1).max(120),
      body: z.string().trim().min(1).max(5000),
      tag: z.string().trim().min(1).max(40).optional(),
    }),
    outputSchema: z.object({ note: NOTE_SCHEMA }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async ({ title, body, tag }) => {
    try {
      const note = await createNote(currentUser(), { title, body, tag });
      return { content: [{ type: "text", text: `Saved your private note "${note.title}" with ID ${note.id}${note.tag ? ` and tag ${note.tag}` : ""}. You can retrieve it immediately with get_note.` }], structuredContent: { note } };
    } catch (error) {
      return failure("Could not save your note: " + (error instanceof Error ? error.message : "unknown error"), { note: null });
    }
  });

  server.registerTool("delete_note", {
    title: "Delete my shop note",
    description: "Permanently delete one of the signed-in user's own notes. Confirm the exact target with the user if it is ambiguous.",
    inputSchema: z.object({ id: z.string().uuid() }),
    outputSchema: z.object({ id: z.string().uuid(), deleted: z.boolean() }),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  }, async ({ id }) => {
    try {
      const deleted = await deleteNote(currentUser(), id);
      if (!deleted) return failure("That note was not found in your account; nothing was deleted.", { id, deleted: false });
      return { content: [{ type: "text", text: "Deleted your note " + id }], structuredContent: { id, deleted: true } };
    } catch (error) {
      return failure("Could not delete your note: " + (error instanceof Error ? error.message : "unknown error"), { id, deleted: false });
    }
  });

  server.registerTool("list_company_members", {
    title: "List company members",
    description: "Show members and roles of the company selected during OAuth authorization. Admin-only; members cannot use this tool.",
    inputSchema: z.object({}),
    outputSchema: z.object({ members: z.array(z.object({ userId: z.string(), role: z.string(), createdAt: z.string() })) }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async () => {
    const user = currentUser();
    if (user.role !== "owner" && user.role !== "admin") return failure("FORBIDDEN: your company role is member; ask an admin to list company members.", { members: [] });
    try {
      const members = await listCompanyMembers(user);
      return { content: [{ type: "text", text: "Found " + members.length + " company member(s)." }], structuredContent: { members } };
    } catch (error) {
      return failure("Could not list company members: " + (error instanceof Error ? error.message : "unknown error"), { members: [] });
    }
  });

  server.registerTool("who_am_i", {
    title: "Show my GearStock identity",
    description: "Return the signed-in user ID, selected company ID and current company role to confirm which company this connector is acting for.",
    inputSchema: z.object({}),
    outputSchema: z.object({ userId: z.string(), orgId: z.string(), role: z.string() }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async () => {
    const { userId, orgId, role } = currentUser();
    return { content: [{ type: "text", text: "Signed in as " + userId + " in company " + orgId + " with role " + role + "." }], structuredContent: { userId, orgId, role } };
  });
  return server;
}
