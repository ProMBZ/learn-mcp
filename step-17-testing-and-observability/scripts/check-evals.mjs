import { readFile } from "node:fs/promises";

const cases = JSON.parse(
  await readFile(new URL("../evals/cases.json", import.meta.url), "utf8"),
);
if (!Array.isArray(cases) || cases.length !== 30) {
  throw new Error("Expected exactly 30 evaluation cases.");
}
const ids = new Set();
for (const item of cases) {
  if (!item || typeof item.id !== "string" ||
      typeof item.prompt !== "string" ||
      typeof item.expectedTool !== "string") {
    throw new Error("Every eval needs id, prompt and expectedTool.");
  }
  if (ids.has(item.id)) throw new Error("Duplicate eval id: " + item.id);
  ids.add(item.id);
}
console.log("PASS: 30 unique read-only tool-choice cases are valid.");
