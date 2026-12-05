import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { afterEach, describe, expect, it } from "vitest";
import { createServer } from "../src/server";
import type { TenantContext } from "../src/types";

const TEST_TENANT: TenantContext = {
  userId: "test-user",
  orgId: "test-company",
  role: "admin",
  tier: "shared",
  requestId: "step17-apps-integration-test",
};

type TestConnection = {
  client: Client;
  handler: ReturnType<typeof createMcpHandler>;
};

const connections: TestConnection[] = [];

async function connectClient(): Promise<Client> {
  const handler = createMcpHandler(() => createServer(TEST_TENANT), { legacy: "reject" });
  const client = new Client(
    {
      name: "gearstock-mcp-apps-test",
      version: "1.0.0",
    },
    {
      versionNegotiation: { mode: "auto" },
    },
  );

  const transport = new StreamableHTTPClientTransport(
    new URL("http://test.local/mcp"),
    {
      fetch: (url, init) => handler.fetch(new Request(url, init)),
    },
  );

  connections.push({ client, handler });
  await client.connect(transport);
  return client;
}

afterEach(async () => {
  const open = connections.splice(0);
  await Promise.all(
    open.map(async ({ client, handler }) => {
      await client.close();
      await handler.close();
    }),
  );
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
        "ui://gearstock/sales-dashboard.html",
        "ui://gearstock/billing.html",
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
    expect(
      result.tools.find((tool) => tool.name === "get_sales_dashboard")?._meta?.ui,
    ).toMatchObject({ resourceUri: "ui://gearstock/sales-dashboard.html" });
    expect(
      result.tools.find((tool) => tool.name === "get_my_plan")?._meta?.ui,
    ).toMatchObject({ resourceUri: "ui://gearstock/billing.html" });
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
    const dashboard = await client.readResource({uri:"ui://gearstock/sales-dashboard.html"});
    const dashboardView = dashboard.contents.find(item=>item.uri==="ui://gearstock/sales-dashboard.html");
    expect(dashboardView && "text" in dashboardView ? dashboardView.text : "").toContain("GearStock Sales Dashboard");
    const billing = await client.readResource({uri:"ui://gearstock/billing.html"});
    const billingView = billing.contents.find(item=>item.uri==="ui://gearstock/billing.html");
    expect(billingView && "text" in billingView ? billingView.text : "").toContain("GearStock Billing");
  });
});
