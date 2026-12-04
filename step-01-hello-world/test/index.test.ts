import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it } from "vitest";

const clients: Client[] = [];

async function connectTestClient(): Promise<Client> {
  const client = new Client({
    name: "step-01-worker-tests",
    version: "1.0.0",
  });

  const transport = new StreamableHTTPClientTransport(
    new URL("http://localhost/mcp"),
    {
      // Route MCP client requests through the Worker entrypoint in the local
      // workerd test runtime. This exercises the actual /mcp route.
      fetch: (input, init) => {
        // Calling a Worker entrypoint directly skips the HTTP network layer,
        // which normally supplies Host. Preserve the handler's DNS-rebinding
        // protection by deriving Host from the request URL in this test adapter.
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

afterEach(async () => {
  const openClients = clients.splice(0);
  await Promise.all(openClients.map((client) => client.close()));
});

describe("Step 01 remote MCP Worker", () => {
  it("exposes a lightweight health endpoint", async () => {
    const response = await exports.default.fetch("http://localhost/");
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      service: "Stockroom Hello World MCP",
      status: "ok",
      mcpEndpoint: "/mcp",
    });
  });

  it("registers and runs greet and get_time", async () => {
    const client = await connectTestClient();

    const listed = await client.listTools();
    expect(listed.tools.map((tool) => tool.name)).toEqual(
      expect.arrayContaining(["greet", "get_time"]),
    );

    const greeting = await client.callTool({
      name: "greet",
      arguments: { name: "Ada" },
    });
    expect(greeting.isError).not.toBe(true);
    expect(
      greeting.content.some(
        (item) => item.type === "text" && item.text.includes("Hello, Ada!"),
      ),
    ).toBe(true);

    const time = await client.callTool({
      name: "get_time",
      arguments: { timezone: "Asia/Karachi" },
    });
    expect(time.isError).not.toBe(true);
    expect(
      time.content.some(
        (item) =>
          item.type === "text" &&
          item.text.includes("Current time in Asia/Karachi:"),
      ),
    ).toBe(true);
  });

  it("returns a recoverable tool error for an invalid IANA timezone", async () => {
    const client = await connectTestClient();

    const result = await client.callTool({
      name: "get_time",
      arguments: { timezone: "Not/A_Timezone" },
    });

    expect(result.isError).toBe(true);
    expect(
      result.content.some(
        (item) =>
          item.type === "text" && item.text.includes("Invalid IANA timezone"),
      ),
    ).toBe(true);
  });

  it("keeps 20 concurrent greet calls isolated from one another", async () => {
    const client = await connectTestClient();
    const names = Array.from({ length: 20 }, (_, index) => `caller-${index + 1}`);

    const results = await Promise.all(
      names.map((name) =>
        client.callTool({
          name: "greet",
          arguments: { name },
        }),
      ),
    );

    expect(results).toHaveLength(20);

    results.forEach((result, index) => {
      expect(result.isError).not.toBe(true);
      expect(
        result.content.some(
          (item) =>
            item.type === "text" &&
            item.text === `Hello, ${names[index]}! Welcome to Stockroom.`,
        ),
      ).toBe(true);
    });
  });
});
