import { spawnSync } from "node:child_process";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const fixture = join(root, "src", "__architecture_guard_fixture__.ts");
const expected = "Only src/db.ts may import pg or construct a PostgreSQL Client";

if (existsSync(fixture)) {
  console.error("Refusing to overwrite existing fixture: " + fixture);
  process.exit(1);
}

try {
  writeFileSync(fixture, 'import { Client } from "pg";\n', "utf8");
  const result = spawnSync(
    process.execPath,
    [join(root, "scripts", "check-architecture.mjs")],
    { cwd: root, encoding: "utf8" },
  );
  const output = (result.stdout ?? "") + (result.stderr ?? "");
  if (result.error || result.status === 0 || !output.includes(expected)) {
    console.error(output);
    console.error("FAIL: architecture guard did not reject the forbidden pg import.");
    process.exitCode = 1;
  } else {
    process.stdout.write(output);
    console.log("PASS: negative self-test proved the guard rejects a direct pg import in src/.");
  }
} finally {
  rmSync(fixture, { force: true });
}
