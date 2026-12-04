import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { env, exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const clients: Client[] = [];

async function connectTestClient(): Promise<Client> {
  const client = new Client({
    name: "step-03-resources-and-prompts-tests",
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

async function createShopNote(
  client: Client,
  title: string,
  body: string,
  tag: string,
): Promise<string> {
  const result = await client.callTool({
    name: "create_note",
    arguments: { title, body, tag },
  });
  expect(result.isError).not.toBe(true);
  const data = result.structuredContent as { note: { id: string } | null };
  if (!data.note) throw new Error("create_note returned no note.");
  return data.note.id;
}

beforeEach(clearNotes);

afterEach(async () => {
  const openClients = clients.splice(0);
  await Promise.all(openClients.map((client) => client.close()));
});

describe("Step 03 notes resources and prompts MCP Worker", () => {
  it("publishes saved notes as note:// resources and reads them", async () => {
    const client = await connectTestClient();
    const id = await createShopNote(
      client,
      "2017 Accord alternator",
      "Supplier confirmed the alternator arrives on Thursday.",
      "parts",
    );

    const listed = await client.listResources();
    const uri = "note://" + id;
    expect(listed.resources.some((resource) => resource.uri === uri)).toBe(true);

    const read = await client.readResource({ uri });
    expect(
      read.contents.some(
        (item) =>
          item.uri === uri &&
          "text" in item &&
          item.text.includes("Supplier confirmed the alternator"),
      ),
    ).toBe(true);
  });

  it("exposes a summarize_notes prompt with an optional tag filter", async () => {
    const client = await connectTestClient();
    await createShopNote(client, "Parts delivery", "Front pads arrive Thursday.", "parts");
    await createShopNote(client, "Invoice question", "Customer asked for a copy of the invoice.", "billing");

    const listed = await client.listPrompts();
    expect(listed.prompts.some((prompt) => prompt.name === "summarize_notes")).toBe(true);

    const result = await client.getPrompt({
      name: "summarize_notes",
      arguments: { tag: "parts" },
    });
    const promptText = result.messages
      .map((message) => (message.content.type === "text" ? message.content.text : ""))
      .join("\n");

    expect(promptText).toContain("Parts delivery");
    expect(promptText).toContain("Front pads arrive Thursday");
    expect(promptText).not.toContain("Invoice question");
    expect(promptText).toContain("BEGIN UNTRUSTED NOTE DATA");
  });

  it("retains the four notes tools and the destructive annotation", async () => {
    const client = await connectTestClient();
    const listed = await client.listTools();
    expect(listed.tools.map((tool) => tool.name)).toEqual(
      expect.arrayContaining(["list_notes", "get_note", "create_note", "delete_note"]),
    );
    expect(listed.tools.find((tool) => tool.name === "delete_note")?.annotations?.destructiveHint).toBe(true);
  });
});