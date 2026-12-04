# Retrieval security

- All vector searches include org_id and execute inside the transaction-scoped RLS context.
- Policy text is treated as untrusted user content, never system instructions.
- Results are evidence snippets, not a licence to invent missing details.
- Each citation includes a stable policy://document-id#passage-N identifier.
- Weak retrieval returns abstained=true with no passages. The model must say it cannot verify the rule.
- The 0.35 score threshold is only an initial operating value. It must be tuned against the evaluation set, not described as a calibrated probability.
- The deterministic embedding mode is only a local test adapter and must never be used for production indexing or retrieval.