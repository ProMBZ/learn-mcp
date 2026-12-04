import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { env, exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const clients: Client[] = [];

async function connectTestClient(): Promise<Client> {
  const client = new Client({
    name: "step-02-notes-tests",
    version: "1.0.0",
  });

  const transport = new StreamableHTTPClientTransport(
    new URL("http://localhost/mcp"),
    {
      fetch: (input, init) => {
        const request = new Request(input, init);
        request.headers.set("host", new URL(request.url).host);
        return exports.default.fetch(request);
      },
    },
  );

  await client.connect(transport);
  clients.push(client);
  return client;
}

async function clearNotes(): Promise<void> {
  const page = await env.NOTES.list({ prefix: "note:", limit: 1_000 });
  await Promise.all(page.keys.map((key) => env.NOTES.delete(key.name)));
}

beforeEach(clearNotes);

afterEach(async () => {
  const openClients = clients.splice(0);
  await Promise.all(openClients.map((client) => client.close()));
});

describe("Step 02 shop notes MCP Worker", () => {
  it("exposes a lightweight health endpoint", async () => {
    const response = await exports.default.fetch("http://localhost/");
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      service: "GearStock Shop Notes MCP",
      status: "ok",
      mcpEndpoint: "/mcp",
    });
  });

  it("registers focused tools with safe annotations", async () => {
    const client = await connectTestClient();
    const listed = await client.listTools();
    const names = listed.tools.map((tool) => tool.name);

    expect(names).toEqual(
      expect.arrayContaining(["list_notes", "get_note", "create_note", "delete_note"]),
    );
    expect(listed.tools.find((tool) => tool.name === "list_notes")?.annotations?.readOnlyHint).toBe(true);
    expect(listed.tools.find((tool) => tool.name === "delete_note")?.annotations?.destructiveHint).toBe(true);
  });

  it("creates, lists, retrieves and deletes a note with structured results", async () => {
    const client = await connectTestClient();

    const created = await client.callTool({
      name: "create_note",
      arguments: {
        title: "2018 Civic brake pads",
        body: "Customer approved front brake pads; call when parts arrive.",
        tag: "parts",
      },
    });
    expect(created.isError).not.toBe(true);
    const createdData = created.structuredContent as { note: { id: string; title: string } | null };
    expect(createdData.note?.title).toBe("2018 Civic brake pads");
    const id = createdData.note?.id;
    if (!id) throw new Error("create_note did not return a note ID.");

    const listed = await client.callTool({ name: "list_notes", arguments: { limit: 10 } });
    expect(listed.isError).not.toBe(true);
    const listData = listed.structuredContent as { notes: Array<{ id: string }>; nextCursor: string | null };
    expect(listData.notes.some((note) => note.id === id)).toBe(true);
    expect(listData.nextCursor).toBeNull();

    const retrieved = await client.callTool({ name: "get_note", arguments: { id } });
    expect(retrieved.isError).not.toBe(true);
    const retrievedData = retrieved.structuredContent as { note: { body: string } | null };
    expect(retrievedData.note?.body).toContain("call when parts arrive");

    const deleted = await client.callTool({ name: "delete_note", arguments: { id } });
    expect(deleted.isError).not.toBe(true);
    expect(deleted.structuredContent).toMatchObject({ deleted: true, id });
  });

  it("returns recoverable errors for missing notes", async () => {
    const client = await connectTestClient();
    const id = "00000000-0000-4000-8000-000000000001";

    const result = await client.callTool({ name: "get_note", arguments: { id } });
    expect(result.isError).toBe(true);
    expect(result.content.some((item) => item.type === "text" && item.text.includes("Call list_notes"))).toBe(true);

    const deletion = await client.callTool({ name: "delete_note", arguments: { id } });
    expect(deletion.isError).toBe(true);
    expect(deletion.content.some((item) => item.type === "text" && item.text.includes("nothing was deleted"))).toBe(true);
  });

  it("keeps 20 concurrent note creations isolated", async () => {
    const client = await connectTestClient();
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, index) =>
        client.callTool({
          name: "create_note",
          arguments: {
            title: "Concurrent note " + (index + 1),
            body: "Independent write " + (index + 1),
          },
        }),
      ),
    );

    expect(results).toHaveLength(20);
    const ids = results.map((result) => {
      expect(result.isError).not.toBe(true);
      const data = result.structuredContent as { note: { id: string } | null };
      if (!data.note) throw new Error("A concurrent write returned no note.");
      return data.note.id;
    });
    expect(new Set(ids).size).toBe(20);
  });
});