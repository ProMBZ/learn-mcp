import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { createMcpHandler } from "agents/mcp/server";
import { afterEach, describe, expect, it } from "vitest";
import { createServer } from "../src/server";

const clients: Client[] = [];

const mcpHandler = createMcpHandler(createServer, {
  route: "/mcp",
  legacy: "reject",
});

async function connectClient(): Promise<Client> {
  const client = new Client({
    name: "gearstock-mcp-apps-test",
    version: "1.0.0",
  });

  const transport = new StreamableHTTPClientTransport(
    new URL("http://localhost/mcp"),
    {
      fetch: (input, init) =>
        mcpHandler.fetch(new Request(input, init)),
    },
  );

  await client.connect(transport);
  clients.push(client);
  return client;
}

afterEach(async () => {
  const open = clients.splice(0);
  await Promise.all(open.map((client) => client.close()));
});

describe("GearStock MCP Apps", () => {
  it("publishes the three UI resources", async () => {
    const client = await connectClient();
    const result = await client.listResources();

    expect(result.resources.map((resource) => resource.uri)).toEqual(
      expect.arrayContaining([
        "ui://gearstock/orders.html",
        "ui://gearstock/sales-chart.html",
        "ui://gearstock/order-form.html",
      ]),
    );
  });

  it("links the data tools and form launcher to their UI resources", async () => {
    const client = await connectClient();
    const result = await client.listTools();

    expect(
      result.tools.find((tool) => tool.name === "list_orders")?._meta?.ui,
    ).toMatchObject({ resourceUri: "ui://gearstock/orders.html" });

    expect(
      result.tools.find((tool) => tool.name === "get_sales_summary")?._meta?.ui,
    ).toMatchObject({ resourceUri: "ui://gearstock/sales-chart.html" });

    expect(
      result.tools.find((tool) => tool.name === "open_order_form")?._meta?.ui,
    ).toMatchObject({ resourceUri: "ui://gearstock/order-form.html" });
  });

  it("serves the generated order form view", async () => {
    const client = await connectClient();
    const result = await client.readResource({
      uri: "ui://gearstock/order-form.html",
    });

    const view = result.contents.find(
      (item) => item.uri === "ui://gearstock/order-form.html",
    );

    expect(view && "text" in view ? view.text : "").toContain(
      "GearStock Order Entry",
    );
  });
});
