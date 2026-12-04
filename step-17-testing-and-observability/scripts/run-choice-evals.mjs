import "dotenv/config";
import { config as loadDotEnv } from "dotenv";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

loadDotEnv({ path: ".dev.vars", override: false });

const apiKey = process.env.ANTHROPIC_API_KEY;
const model = process.env.ANTHROPIC_MODEL;
const stagingUrl = process.env.MCP_STAGING_URL;
const stagingToken = process.env.MCP_STAGING_TOKEN;
for (const [name, value] of Object.entries({
  ANTHROPIC_API_KEY: apiKey,
  ANTHROPIC_MODEL: model,
  MCP_STAGING_URL: stagingUrl,
  MCP_STAGING_TOKEN: stagingToken,
})) {
  if (!value) throw new Error(name + " must be set in .dev.vars or the environment.");
}

const cases = JSON.parse(await readFile(new URL("../evals/cases.json", import.meta.url), "utf8"));

async function fetchMcpTools() {
  const client = new Client(
    { name: "gearstock-step-17-choice-eval", version: "1.0.0" },
    { versionNegotiation: { mode: "auto" } },
  );
  const transport = new StreamableHTTPClientTransport(new URL(stagingUrl), {
    requestInit: {
      headers: {
        authorization: "Bearer " + stagingToken,
      },
    },
  });

  try {
    await client.connect(transport);
    const result = await client.listTools();
    return result.tools
      .filter((tool) => tool.annotations?.readOnlyHint === true)
      .map((tool) => ({
        name: tool.name,
        description: tool.description ?? "",
        input_schema: tool.inputSchema ?? {
          type: "object",
          properties: {},
          additionalProperties: false,
        },
      }));
  } finally {
    await client.close().catch(() => undefined);
  }
}

async function chooseTool(tools, prompt) {
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model,
      max_tokens: 1200,
      tool_choice: { type: "auto" },
      tools,
      system: "Select the best GearStock read-only tool. Never invent IDs. Never request or select a write action.",
      messages: [{ role: "user", content: prompt }],
    }),
    signal: AbortSignal.timeout(45000),
  });
  if (!response.ok) throw new Error("Anthropic Messages API failed with HTTP " + response.status + ".");
  const result = await response.json();
  const block = (result.content ?? []).find((item) => item.type === "tool_use");
  return block ? { name: block.name, inputKeys: Object.keys(block.input ?? {}).sort() } : null;
}

const tools = await fetchMcpTools();
if (tools.length === 0) throw new Error("Staging server exposes no read-only tools.");
const available = new Set(tools.map((tool) => tool.name));
for (const item of cases) {
  if (!available.has(item.expectedTool)) throw new Error("Expected tool is missing: " + item.expectedTool);
}

const results = [];
for (const item of cases) {
  const chosen = await chooseTool(tools, item.prompt);
  const passed = chosen?.name === item.expectedTool;
  results.push({
    id: item.id,
    expectedTool: item.expectedTool,
    chosenTool: chosen?.name ?? null,
    inputKeys: chosen?.inputKeys ?? [],
    expectedWidget: item.expectedWidget ?? null,
    passed,
  });
  console.log((passed ? "PASS " : "FAIL ") + item.id + ": expected " +
    item.expectedTool + ", chosen " + (chosen?.name ?? "none"));
}

const summary = {
  createdAt: new Date().toISOString(),
  model,
  stagingToolCount: tools.length,
  caseCount: results.length,
  passed: results.filter((r) => r.passed).length,
  failed: results.filter((r) => !r.passed).length,
  results,
};
const destination = new URL("../evals/results/latest.json", import.meta.url);
await mkdir(dirname(fileURLToPath(destination)), { recursive: true });
await writeFile(destination, JSON.stringify(summary, null, 2) + "\n", { mode: 0o600 });
console.log("Choice-only evaluation: " + summary.passed + "/" + summary.caseCount + " passed.");
if (summary.failed > 0) process.exitCode = 1;
