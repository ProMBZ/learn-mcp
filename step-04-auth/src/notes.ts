import { env } from "cloudflare:workers";
import { z } from "zod";
import type { AuthenticatedUser } from "./types";

export const NOTE_SCHEMA = z.object({
  id: z.string().uuid(),
  title: z.string().min(1).max(120),
  body: z.string().min(1).max(5000),
  tag: z.string().min(1).max(40).nullable(),
  createdAt: z.string().datetime(),
});
export type Note = z.infer<typeof NOTE_SCHEMA>;

export function notePrefix(user: AuthenticatedUser): string {
  return "org:" + user.orgId + ":user:" + user.userId + ":note:";
}
function noteKey(user: AuthenticatedUser, id: string): string {
  return notePrefix(user) + id;
}
export async function listNotes(
  user: AuthenticatedUser,
  cursor: string | undefined,
  limit: number,
): Promise<{ notes: Note[]; nextCursor: string | null }> {
  const page = await env.NOTES.list({ prefix: notePrefix(user), limit, ...(cursor ? { cursor } : {}) });
  const stored = await Promise.all(page.keys.map((key) => env.NOTES.get(key.name)));
  const notes = stored.flatMap((raw) => {
    if (!raw) return [];
    const parsed = NOTE_SCHEMA.safeParse(JSON.parse(raw));
    return parsed.success ? [parsed.data] : [];
  });
  return { notes, nextCursor: page.list_complete ? null : page.cursor ?? null };
}
export async function getNote(user: AuthenticatedUser, id: string): Promise<Note | null> {
  const raw = await env.NOTES.get(noteKey(user, id));
  if (!raw) return null;
  const parsed = NOTE_SCHEMA.safeParse(JSON.parse(raw));
  if (!parsed.success) throw new Error("Stored note is corrupt or has an unexpected shape.");
  return parsed.data;
}
export async function createNote(
  user: AuthenticatedUser,
  input: { title: string; body: string; tag?: string },
): Promise<Note> {
  const note = NOTE_SCHEMA.parse({
    id: crypto.randomUUID(), title: input.title, body: input.body,
    tag: input.tag ?? null, createdAt: new Date().toISOString(),
  });
  await env.NOTES.put(noteKey(user, note.id), JSON.stringify(note));
  return note;
}
export async function deleteNote(user: AuthenticatedUser, id: string): Promise<boolean> {
  if (!(await getNote(user, id))) return false;
  await env.NOTES.delete(noteKey(user, id));
  return true;
}
export async function listCompanyMembers(user: AuthenticatedUser) {
  if (user.role !== "owner" && user.role !== "admin") throw new Error("FORBIDDEN: only company admins can list members.");
  const result = await env.AUTH_DB.prepare(
    'SELECT "userId" AS userId, role, "createdAt" AS createdAt FROM member WHERE "organizationId" = ?1 ORDER BY "createdAt"',
  ).bind(user.orgId).all<{ userId: string; role: string; createdAt: string }>();
  return result.results ?? [];
}
