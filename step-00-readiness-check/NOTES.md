# Step 00: Readiness Check Notes

## Environment status

The learner confirmed on 4 December 2026 that the required accounts and local tools are set up.

| Requirement | Status | Evidence / next check |
| --- | --- | --- |
| GitHub fork | Verified | `ProMBZ/learn-mcp` is synced with `panaversity/learn-mcp` at upstream commit `2201172e37486700dfc2f717516b3905f9df5601`. |
| Git, Node.js and npm | Learner-confirmed | Run the version commands below locally and record the actual output. |
| Claude paid subscription | Learner-confirmed | Claude Desktop / Claude Code access is available. |
| Cloudflare account | Learner-confirmed | Wrangler login and a `workers.dev` subdomain still need to be verified locally. |
| Neon account | Learner-confirmed | Create the first project when Step 05 requires it. |
| ChatGPT | Defer client testing | Do not block initial implementation on ChatGPT setup. Revisit cross-client verification before submission. |

## Local version evidence

Run from PowerShell and paste the real output here. Do not guess or manually fill in versions.

```powershell
node --version
npm --version
git --version
```

- Node.js: pending local verification
- npm: pending local verification
- Git: pending local verification

## Seven readiness checks

The checks below are intentionally not marked as passed merely because an AI agent created this file. The learner should complete each exercise in the Step 00 README and record evidence.

| Check | Status | Evidence |
| --- | --- | --- |
| Git and GitHub | In progress | Fork sync verified; learner still needs to demonstrate local diff, commit, tag and push workflow. |
| Terminal | In progress | Run the version checks and the commands in Step 01. |
| Reading TypeScript | In progress | Complete the three questions in the Step 00 README. |
| HTTP, JSON and APIs | In progress | Run the GitHub API curl exercise in the Step 00 README. |
| SQL basics | In progress | Complete the SQL exercise in the Step 00 README. |
| Keeping secrets safe | In progress | Confirm that `.dev.vars`, API keys and database URLs never enter Git. |
| Claude project workflow | In progress | Open the local clone in a Claude project and verify that Claude can edit files and run approved commands. |

## Working rules

- Work in the local clone of this fork.
- Read the repository's `AGENTS.md` before every new step.
- Claude may edit files and run routine checks, but must not commit or push.
- The learner reviews every diff and performs Git commits, tags and pushes.
- Use only bootcamp-specific Cloudflare, Neon and Stripe test resources.
- Never commit secrets. Keep local values in `.dev.vars` and commit only placeholder examples.
- A test is passed only when its real output has been inspected.

## Next action

Continue with `step-01-hello-world/`. Install dependencies, generate Worker types, run typechecking and tests, then start the local Worker and inspect `/mcp` with the MCP Inspector.

## Cloudflare free-plan note

Some older step URLs may no longer respond because the Cloudflare free plan limits the account to 11 Workers. When newer Workers were deployed, older Workers were removed or replaced. Treat the live URL recorded in each current `NOTES.md` as authoritative; a missing older URL is an infrastructure-plan limitation, not a failed MCP implementation.

## Reflection

Complete these three lines in your own words after finishing the readiness exercises:

- What I learned:
- What was hard and how I got past it:
- What I will learn next on my own:
