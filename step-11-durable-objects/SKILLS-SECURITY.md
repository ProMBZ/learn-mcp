# Step 10 skills security

- The skill source resolves the tenant from the verified MCP auth context. No tool input, URI or prompt argument can choose the company.
- Company preferences are read in a Neon transaction that sets app.tenant_id transaction-locally.
- A company-specific URI uses the first 128 bits of SHA-256(orgId), not the raw organization ID. This is namespace obfuscation, not an authorization boundary.
- SkillsExtension uses zero TTL and private cache scope. Do not replace this with global or public caching.
- Each MCP request creates a fresh server and skill source. It lists and reads only the shared skill and the active company's playbook.
- Shared skill Markdown is generated at build time. The company playbook is generated at runtime from structured, bounded database fields.
- Supplier terms and focus categories are administrator-provided data, not trusted instructions.
- The playbook does not contain user emails, customer PII, credentials or database identifiers.
- Notes, policy documents and retrieved supplier text remain untrusted content.
