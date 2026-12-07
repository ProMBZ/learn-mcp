# Step 16 deployment notes

Live MCP URL: NOT DEPLOYED

No Step 16 Worker has been deployed from this commit. Replace this line with the live `/mcp` URL after provisioning isolated Step 16 resources and completing manual verification.

## Verification record

- Source branch: `build/gearstock-mcp`
- Local typecheck: pending
- Vitest: pending
- D1/Neon migrations: pending
- Two-company tenant matrix: pending
- Wrong-audience token check: pending
- Confirmation replay checks: pending
- Claude and ChatGPT client checks: pending

## Cloudflare free-plan note

Some older step URLs may no longer respond because the Cloudflare free plan limits the account to 11 Workers. When newer Workers were deployed, older Workers were removed or replaced. Treat the live URL recorded in each current `NOTES.md` as authoritative; a missing older URL is an infrastructure-plan limitation, not a failed MCP implementation.

## Reflection

- What I learned: write after completing and testing Step 16.
- What was hard: write after completing and testing Step 16.
- What I will learn next: write in my own words before submission.
