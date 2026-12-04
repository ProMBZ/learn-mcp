import { env } from "cloudflare:workers";
import { z } from "zod";

export const NOTE_PREFIX = "note:";

export const noteSchema = z.object({
  id: z.string().uuid(),
  title: z.string().min(1).max(120),
  body: z.string().min(1).max(5_000),
  tag: z.string().min(1).max(40).nullable(),
  createdAt: z.string().datetime(),
});

export type Note = z.infer<typeof noteSchema>;

function keyFor(id: string): string {
  return NOTE_PREFIX + id;
}

export async function getNote(id: string): Promise<Note | null> {
  const raw = await env.NOTES.get(keyFor(id));
  if (raw === null) return null;

  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error("Stored note " + id + " is not valid JSON.");
  }

  const parsed = noteSchema.safeParse(value);
  if (!parsed.success) {
    throw new Error("Stored note " + id + " does not match the note schema.");
  }

  return parsed.data;
}

export async function createNote(input: {
  title: string;
  body: string;
  tag?: string;
}): Promise<Note> {
  const note = noteSchema.parse({
    id: crypto.randomUUID(),
    title: input.title,
    body: input.body,
    tag: input.tag ?? null,
    createdAt: new Date().toISOString(),
  });

  await env.NOTES.put(keyFor(note.id), JSON.stringify(note));
  return note;
}

export async function deleteNote(id: string): Promise<boolean> {
  const existing = await getNote(id);
  if (!existing) return false;

  await env.NOTES.delete(keyFor(id));
  return true;
}

export async function listNotesPage(
  cursor: string | undefined,
  limit: number,
): Promise<{ notes: Note[]; nextCursor: string | null }> {
  const page = await env.NOTES.list({
    prefix: NOTE_PREFIX,
    limit,
    ...(cursor ? { cursor } : {}),
  });

  const ids = page.keys.map((key) => key.name.slice(NOTE_PREFIX.length));
  const loaded = await Promise.all(ids.map((id) => getNote(id)));
  const notes = loaded.filter((note): note is Note => note !== null);

  return {
    notes,
    nextCursor: page.list_complete ? null : page.cursor ?? null,
  };
}

export async function listAllNotes(): Promise<Note[]> {
  const notes: Note[] = [];
  let cursor: string | undefined;

  while (true) {
    const page = await env.NOTES.list({
      prefix: NOTE_PREFIX,
      limit: 1_000,
      ...(cursor ? { cursor } : {}),
    });

    const ids = page.keys.map((key) => key.name.slice(NOTE_PREFIX.length));
    const loaded = await Promise.all(ids.map((id) => getNote(id)));
    notes.push(...loaded.filter((note): note is Note => note !== null));

    if (page.list_complete) break;
    if (!page.cursor) {
      throw new Error("Workers KV returned an incomplete page without a cursor.");
    }
    cursor = page.cursor;
  }

  return notes.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}