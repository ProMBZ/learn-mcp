# Step 17 deployment notes

Live MCP URL: NOT DEPLOYED

No Step 17 Worker has been deployed from this commit. Replace this line with the live /mcp URL after creating isolated Step 17 resources and completing the two-client test.

## Verification record

- Source branch: build/gearstock-mcp
- Local typecheck: pending
- Vitest: pending
- Architecture check: pending local run
- Architecture negative self-test: pending local run
- 30-case model choice evaluation: not run
- Two-company tenant matrix: pending
- Claude and ChatGPT client checks: pending
- Cloudflare Logs and Traces manual inspection: pending

## Required local proof

Run npm run architecture:check and npm run architecture:self-test from this folder. The self-test adds a temporary source file with a forbidden direct pg import, checks that the guard rejects it, then removes the file. Record its output here after running it locally.

Run npm run evals:check to validate the 30 synthetic cases. npm run evals requires a short-lived read-only staging token, an Anthropic API key and a current model in local .dev.vars. It calls tools/list only and asks the model to select a read-only tool; it does not execute selected tools.

## Cloudflare free-plan note

Some older step URLs may no longer respond because the Cloudflare free plan limits the account to 11 Workers. When newer Workers were deployed, older Workers were removed or replaced. Treat the live URL recorded in each current `NOTES.md` as authoritative; a missing older URL is an infrastructure-plan limitation, not a failed MCP implementation.

## Reflection

- What I learned: write after completing and testing Step 17.
- What was hard: write after completing and testing Step 17.
- What I will learn next: write in my own words before submission.
