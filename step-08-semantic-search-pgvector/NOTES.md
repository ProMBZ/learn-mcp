Live MCP URL: https://learn-mcp-step-08.ai-coders.workers.dev/mcp

Project defence video: [Step 08 defence recording](https://drive.google.com/file/d/1Xwg1QA4IF4aeB2TSzIOgHrhPDZGRHmYy/view?usp=sharing)

# Step 08: Search by Meaning with pgvector

## Goal

Use bge-m3 embeddings in Workers AI and pgvector in Neon to answer company policy questions with passage-level citations or abstain when evidence is weak.

## Implementation

- Worker: learn-mcp-step-08
- Embedding model: @cf/baai/bge-m3 through the AI binding
- Vector dimension: 1,024
- Vector store: pgvector in the same Neon database and same org_id RLS tables
- Tools: search_sales_policy, find_products, add_policy_document
- Retrieval: cosine-distance ranking, top three policy passages and an initial 0.35 similarity threshold
- Ingestion: admin-only; documents split into bounded passages and embedded before insert
- Evaluation: 12 cases in test/evals/retrieval.json, run with npm run eval:retrieval

## Setup

1. Apply db/migrations/005_pgvector.sql to both shared and dedicated Neon databases.
2. Set CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_AI_API_TOKEN and NEON_ADMIN_DATABASE_URL in the ignored .dev.vars file.
3. Run npm run db:seed:policies to create the two demo companies' policy documents and product description vectors.
4. Seed your actual company from the demo dataset with npm run db:seed -- <org-id>.
5. Set TEST_DATABASE_URL to a least-privilege database role that can see the two test tenant datasets through RLS.

## Test-only deterministic vectors

For tests that must not call the hosted model, set EMBEDDING_MODE=deterministic in the local .dev.vars file. The deterministic embedder only checks vector handling and is not a substitute for semantic evaluation. Remove that setting or set EMBEDDING_MODE=workers-ai before live retrieval tests.

## Run

\`\`\`powershell
npm install
npm run typecheck
npm test
npm run eval:retrieval
npm run dev
\`\`\`

## Evaluation rule

The evaluation script uses the real bge-m3 service and the restricted application role. The 0.35 threshold is an initial value, not a proven universal cutoff. Review false positives and false abstentions, adjust the threshold from evidence, and update the 12-case set when policy wording changes.

## Verification status

Implementation is committed, typechecked, deployed and manually demonstrated in Claude and ChatGPT.

| Check | Status |
| --- | --- |
| pgvector extension and migration applied to the configured Neon branch | Passed: `005_pgvector.sql` already applied |
| AI binding configured | Passed: Workers AI binding deployed with `EMBEDDING_MODE=workers-ai` |
| Hyperdrive query caching | Passed: disabled on existing config `0c425e52961b40ffb3489fad3fde49ae` |
| Auth D1 migrations | Passed: Step 08 D1 migrations applied remotely |
| OAuth/MCP endpoint | Passed: live `/mcp` returns the expected 401 challenge and resource metadata is available |
| Auth UI and logo | Passed: white responsive auth/consent UI and GearStock logo deployed |
| Signup state and retrieval readability | Passed: post-signup state is explicit; policy citations and product matches are included in plain-text MCP summaries |
| Policy fixtures embedded | Passed: policy search returned a cited policy passage and abstained before indexing |
| Local deterministic embedding tests | Pending |
| 12-question live retrieval eval | Pending |
| Cross-tenant retrieval checks | Pending |
| Claude connection | Passed: cited answer and abstention screenshots saved as `claude.png` |
| ChatGPT connection | Passed: cited answer and abstention screenshots saved as `chatgpt.png` |
| Project defence | Passed: recording linked above |

## Deployment note

The Worker is deployed as `learn-mcp-step-08` at the URL above. Both shared and enterprise bindings currently reference the existing Hyperdrive configuration `0c425e52961b40ffb3489fad3fde49ae`; no new Hyperdrive was created. The Cloudflare free-plan limit may make older step URLs unavailable after replacing Workers, so the live URL recorded here is authoritative.

## Cloudflare free-plan note

Some older step URLs may no longer respond because the Cloudflare free plan limits the account to 11 Workers. When newer Workers were deployed, older Workers were removed or replaced. Treat the live URL recorded in each current `NOTES.md` as authoritative; a missing older URL is an infrastructure-plan limitation, not a failed MCP implementation.

## Reflection

Complete after the live retrieval evaluation:

- What I learned: Semantic retrieval combines Workers AI embeddings, pgvector ranking and citations so answers can be grounded in company policy.
- What was hard and how I got past it: The first client response hid structured citation fields, so I added readable citation text to the MCP response and verified it again.
- What I will learn next on my own: How to improve retrieval evaluation and prove cross-tenant isolation with a larger question set.
