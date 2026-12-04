# Step 06 database security

- The PostgreSQL app role must not own tables, administer the database or have BYPASSRLS.
- Hyperdrive must use gearstock_app rather than the Neon owner account.
- Each request starts a transaction and sets app.tenant_id with set_config(..., true).
- Tool queries retain explicit org_id predicates as defence in depth.
- RLS policies use USING and WITH CHECK, and tables use FORCE ROW LEVEL SECURITY.
- A data matrix run as database owner proves nothing; use the restricted app role on a disposable branch.