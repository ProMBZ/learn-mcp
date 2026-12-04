# Step 05 database and query security review

## Data boundary

- The verified GearStock OAuth context supplies the company ID. No sales tool accepts an \`org_id\` or user ID from model input.
- Every business query uses fixed SQL selected from the \`BUSINESS_QUESTIONS\` allowlist and parameterized values.
- The ten named business questions all include an explicit \`org_id = $1\` predicate.
- The normalized primary keys and foreign keys include \`org_id\`, so a child row cannot reference another company's customer, product or order.
- The staging spreadsheet is also keyed by company. Demo and user-owned data are copied into the intended company explicitly.
- D1 remains the identity database. Neon holds only business data; the two connection strings and credentials must not be shared.

## Query and connection handling

- The model can choose a named business question, but it cannot send SQL.
- Date ranges and result limits are validated before the query runs.
- The Worker uses node-postgres and registers an error listener before connecting.
- Connections are closed in a \`finally\` block. Transaction helpers roll back on failure.
- Database connection strings belong in ignored \`.dev.vars\` locally and Wrangler secrets in deployment.

## Known limitation at this step

Step 05 adds application-level company scoping and tenant-inclusive relational keys, but it does not yet provide the database-level forced row-level security boundary. That is the purpose of Step 06. Do not describe Step 05 alone as protected against a missing company predicate.

## Verification still required

- Run both numbered migrations against a fresh, disposable Neon branch.
- Run the seed script and check the expected company sees the demo sales rows.
- Run the query tests and verify each named query remains parameterized and company-scoped.
- Complete the Step 06 RLS and restricted-role tests before treating the database boundary as production-ready.
