#!/usr/bin/env bash
# Static source guard only. It cannot prove runtime isolation, resolve all
# aliases/dynamic imports, understand generated code or validate deployment.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
failures=0
tmpdir="$(mktemp -d)"
trap 'rm -rf "$tmpdir"' EXIT

fail() {
  printf 'FAIL: %s\n' "$1" >&2
  failures=$((failures + 1))
}

for required in src src/db.ts src/tenant.ts app/src test scripts; do
  if [[ ! -e "$required" ]]; then
    fail "required path is missing: $required"
  fi
done

check_no_match() {
  local rule="$1"
  local pattern="$2"
  local directory="$3"
  local allowed="$4"
  local list="$tmpdir/files-$RANDOM"

  if ! find "$directory" -type f \( -name '*.ts' -o -name '*.tsx' -o -name '*.js' -o -name '*.mjs' \) -print0 > "$list"; then
    fail "could not search $directory for rule: $rule"
    return
  fi

  while IFS= read -r -d '' file; do
    if [[ -n "$allowed" && "$file" == "$allowed" ]]; then
      continue
    fi

    local output
    if output="$(grep -nE "$pattern" "$file" 2>&1)"; then
      fail "$rule violated in $file: $output"
    else
      local status=$?
      if [[ "$status" -ne 1 ]]; then
        fail "search failed for '$rule' in $file: $output"
      fi
    fi
  done < "$list"
}

PG_PATTERN="from ['\"]pg['\"]|require\\(['\"]pg['\"]\\)|new[[:space:]]+Client"
check_no_match "Only src/db.ts may import pg or construct a PostgreSQL Client" "$PG_PATTERN" src "src/db.ts"

TX_PATTERN="client\\.query\\(['\"](BEGIN|COMMIT|ROLLBACK)|set_config\\(['\"]app\\.tenant_id"
check_no_match "Only src/db.ts may own transactions and tenant set_config" "$TX_PATTERN" src "src/db.ts"

TENANT_PATTERN="(export[[:space:]]+)?function[[:space:]]+(tenantKey|tenantObjectName|tenantEnvelope)[[:space:]]*\\(|(export[[:space:]]+)?const[[:space:]]+(tenantKey|tenantObjectName|tenantEnvelope)[[:space:]]*="
check_no_match "Tenant naming/envelope helpers are defined only in src/tenant.ts" "$TENANT_PATTERN" src "src/tenant.ts"

check_no_match "Worker source must use Cloudflare env bindings, not process.env" "process\\.env" src ""

check_no_match "Tool input schemas must not accept caller-supplied orgId/userId" "(orgId|userId)[[:space:]]*:[[:space:]]*z\\." src ""

check_no_match "React widgets must not insert raw HTML" "dangerouslySetInnerHTML|\\.innerHTML[[:space:]]*=|\\.outerHTML[[:space:]]*=" app/src ""

if ! command -v git >/dev/null 2>&1; then
  fail "git is required to verify tracked secret files"
else
  if tracked_secrets="$(git ls-files -- '.dev.vars' '.migration.env' '**/.dev.vars' '**/.migration.env' 2>&1)"; then
    if [[ -n "$tracked_secrets" ]]; then
      fail "secret files are tracked by Git: $tracked_secrets"
    fi
  else
    fail "git ls-files failed while checking tracked secrets: $tracked_secrets"
  fi
fi

if [[ "$failures" -gt 0 ]]; then
  printf '\nArchitecture check failed with %s violation(s).\n' "$failures" >&2
  exit 1
fi

printf 'PASS: architecture boundaries hold for the checked source patterns.\n'
