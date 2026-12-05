#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
fixture="src/__architecture_guard_fixture__.ts"
output="$(mktemp)"
trap 'rm -f "$fixture" "$output"' EXIT

if [[ -e "$fixture" ]]; then
  printf 'Refusing to overwrite existing fixture: %s\n' "$fixture" >&2
  exit 1
fi

printf 'import { Client } from "pg";\n' > "$fixture"

if bash scripts/check-architecture.sh >"$output" 2>&1; then
  printf 'FAIL: architecture guard accepted a direct pg import outside src/db.ts.\n' >&2
  exit 1
fi

if ! grep -q "Only src/db.ts may import pg or construct a PostgreSQL Client" "$output"; then
  cat "$output" >&2
  printf 'FAIL: checker failed for an unexpected rule.\n' >&2
  exit 1
fi

cat "$output"
rm -f "$fixture"
printf 'PASS: negative self-test proved the guard rejects a direct pg import in src/.\n'
