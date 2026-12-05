import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sourceExtensions = new Set([".ts", ".tsx", ".js", ".mjs"]);
const failures = [];

function fail(message) {
  failures.push(message);
  console.error("FAIL: " + message);
}

function walk(directory) {
  const files = [];
  if (!existsSync(directory)) return files;
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...walk(fullPath));
    else if (entry.isFile() && sourceExtensions.has(extname(entry.name))) files.push(fullPath);
  }
  return files;
}

for (const required of ["src", "src/db.ts", "src/tenant.ts", "app/src", "test", "scripts"]) {
  if (!existsSync(join(root, required))) fail("required path is missing: " + required);
}

function checkNoMatch(rule, pattern, directory, allowed = "") {
  const absoluteDirectory = join(root, directory);
  if (!existsSync(absoluteDirectory)) {
    fail("could not search missing directory " + directory + " for rule: " + rule);
    return;
  }

  for (const file of walk(absoluteDirectory)) {
    const relativePath = relative(root, file).split(sep).join("/");
    if (allowed && relativePath === allowed) continue;
    let source;
    try {
      source = readFileSync(file, "utf8");
    } catch (error) {
      fail("could not read " + relativePath + " for rule '" + rule + "': " + String(error));
      continue;
    }
    const match = source.match(pattern);
    if (match) {
      const line = source.slice(0, match.index).split(/\r?\n/).length;
      fail(rule + " violated in " + relativePath + ":" + line + ": " + match[0]);
    }
  }
}

checkNoMatch(
  "Only src/db.ts may import pg or construct a PostgreSQL Client",
  /from\s+["']pg["']|require\(["']pg["']\)|new\s+Client/,
  "src",
  "src/db.ts",
);
checkNoMatch(
  "Only src/db.ts may own transactions and tenant set_config",
  /client\.query\(["'](BEGIN|COMMIT|ROLLBACK)|set_config\(["']app\.tenant_id/,
  "src",
  "src/db.ts",
);
checkNoMatch(
  "Tenant naming/envelope helpers are defined only in src/tenant.ts",
  /(export\s+)?function\s+(tenantKey|tenantObjectName|tenantEnvelope)\s*\(|(export\s+)?const\s+(tenantKey|tenantObjectName|tenantEnvelope)\s*=/,
  "src",
  "src/tenant.ts",
);
checkNoMatch(
  "Worker source must use Cloudflare env bindings, not process.env",
  /process\.env/,
  "src",
);
checkNoMatch(
  "Tool input schemas must not accept caller-supplied orgId/userId",
  /(orgId|userId)\s*:\s*z\./,
  "src",
);
checkNoMatch(
  "React widgets must not insert raw HTML",
  /dangerouslySetInnerHTML|\.innerHTML\s*=|\.outerHTML\s*=/,
  "app/src",
);

const gitRoot = spawnSync("git", ["rev-parse", "--show-toplevel"], {
  cwd: root,
  encoding: "utf8",
});
if (gitRoot.error || gitRoot.status !== 0) {
  fail("git is required to verify tracked secret files: " + (gitRoot.error?.message ?? gitRoot.stderr.trim()));
} else {
  const repositoryRoot = gitRoot.stdout.trim();
  const tracked = spawnSync("git", ["ls-files"], {
    cwd: repositoryRoot,
    encoding: "utf8",
  });
  if (tracked.error || tracked.status !== 0) {
    fail("git ls-files failed while checking tracked secrets: " + (tracked.error?.message ?? tracked.stderr.trim()));
  } else {
    const stepPrefix = relative(repositoryRoot, root).split(sep).join("/");
    const secrets = tracked.stdout
      .split(/\r?\n/)
      .filter(Boolean)
      .filter((file) => {
        const localPath = stepPrefix
          ? (file.startsWith(stepPrefix + "/") ? file.slice(stepPrefix.length + 1) : "")
          : file;
        return localPath.split("/").some((part) => part === ".dev.vars" || part === ".migration.env");
      });
    if (secrets.length) fail("secret files are tracked by Git: " + secrets.join(", "));
  }
}

if (failures.length) {
  console.error("\nArchitecture check failed with " + failures.length + " violation(s).");
  process.exit(1);
}
console.log("PASS: architecture boundaries hold for the checked source patterns.");
