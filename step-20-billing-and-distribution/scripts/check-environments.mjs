import { readFile } from "node:fs/promises";

const config = JSON.parse(await readFile(new URL("../wrangler.jsonc", import.meta.url), "utf8"));
const requireProvisioned = process.argv.includes("--require-provisioned");
const environments = [
  { name: "dev", value: config },
  { name: "staging", value: config.env?.staging },
  { name: "production", value: config.env?.production },
];
function need(value, label) {
  if (typeof value !== "string" || value.length === 0) throw new Error(label + " is missing.");
}
function unique(values, label) {
  if (values.some((value) => typeof value !== "string" || value.length === 0) || new Set(values).size !== values.length) {
    throw new Error(label + " must be present and unique across all environments.");
  }
}
if (config.name !== "learn-mcp-step-20") throw new Error("Unexpected top-level Worker name.");
unique(environments.map((x) => x.value?.d1_databases?.[0]?.database_name), "D1 database names");
unique(environments.map((x) => x.value?.d1_databases?.[0]?.database_id), "D1 database IDs");
unique(environments.map((x) => x.value?.kv_namespaces?.[0]?.id), "KV namespace IDs");
unique(environments.map((x) => x.value?.hyperdrive?.[0]?.id), "Shared Hyperdrive IDs");
unique(environments.map((x) => x.value?.hyperdrive?.[1]?.id), "Enterprise Hyperdrive IDs");
unique(environments.map((x) => x.value?.workflows?.[0]?.name), "Workflow names");
for (const { name, value } of environments) {
  if (!value) throw new Error("Missing Wrangler environment: " + name);
  need(value.vars?.AUTH_BASE_URL, name + " AUTH_BASE_URL");
  need(value.vars?.MCP_RESOURCE, name + " MCP_RESOURCE");
  need(value.vars?.PUBLIC_BASE_URL, name + " PUBLIC_BASE_URL");
  if (!value.vars.MCP_RESOURCE.endsWith("/mcp")) throw new Error(name + " MCP_RESOURCE must end in /mcp.");
  if (value.d1_databases?.[0]?.binding !== "AUTH_DB") throw new Error(name + " must bind AUTH_DB.");
  if (!value.kv_namespaces?.some((b) => b.binding === "SETTINGS")) throw new Error(name + " must bind SETTINGS.");
  const hyperdrive = new Set((value.hyperdrive ?? []).map((b) => b.binding));
  if (!hyperdrive.has("HYPERDRIVE_SHARED") || !hyperdrive.has("HYPERDRIVE_ENTERPRISE")) {
    throw new Error(name + " must bind both Hyperdrive configurations.");
  }
  const durable = new Set((value.durable_objects?.bindings ?? []).map((b) => b.name));
  if (!durable.has("USER_STATE") || !durable.has("COMPANY_EVENTS") || !durable.has("COMPANY_USAGE")) throw new Error(name + " must bind all three Durable Objects.");
  const queueNames = [
    ...(value.queues?.producers ?? []).map((b) => b.queue),
    ...(value.queues?.consumers ?? []).map((b) => b.queue),
    ...(value.queues?.consumers ?? []).map((b) => b.dead_letter_queue).filter(Boolean),
  ];
  if (queueNames.some((queue) => !queue.includes("step-20"))) throw new Error(name + " has a Queue name outside Step 18.");
  if ((value.migrations ?? []).map((m) => m.tag).join(",") !== "v1,v2,v3") {
    throw new Error(name + " must preserve Durable Object migrations v1,v2,v3.");
  }
  if (value.workflows?.[0]?.binding !== "SALES_REPORT") throw new Error(name + " must bind SALES_REPORT.");
  if (value.vars?.BETTER_AUTH_SECRET || value.vars?.REQUEST_STATE_HMAC_SECRET) {
    throw new Error("Secrets must not appear in Wrangler vars.");
  }
  if (requireProvisioned) {
    const resourceIds = [
      value.d1_databases[0].database_id,
      value.kv_namespaces.find((binding) => binding.binding === "SETTINGS")?.id,
      ...value.hyperdrive.map((binding) => binding.id),
    ];
    if (resourceIds.some((id) => typeof id !== "string" || id.includes("REPLACE_WITH"))) {
      throw new Error(name + " still contains a placeholder Cloudflare resource ID. Create the resources and update wrangler.jsonc before deploying.");
    }
  }
}
console.log("PASS: dev, staging and production use distinct resource names/IDs, bindings and DO migration history.");
