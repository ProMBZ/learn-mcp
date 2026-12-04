CREATE TABLE IF NOT EXISTS public.tenant_skill_preferences (
 org_id TEXT PRIMARY KEY,
 monthly_sales_target NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK(monthly_sales_target>=0),
 purchase_approval_threshold NUMERIC(14,2) NOT NULL DEFAULT 500 CHECK(purchase_approval_threshold>=0),
 preferred_supplier_terms TEXT NOT NULL DEFAULT 'Net 15 by invoice unless a written exception is approved.',
 focus_categories TEXT[] NOT NULL DEFAULT ARRAY[]::text[],
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.tenant_skill_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_skill_preferences FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_skill_preferences_isolation ON public.tenant_skill_preferences
 USING(org_id=current_setting('app.tenant_id',true))
 WITH CHECK(org_id=current_setting('app.tenant_id',true));
GRANT SELECT,INSERT,UPDATE,DELETE ON public.tenant_skill_preferences TO gearstock_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT,INSERT,UPDATE,DELETE ON TABLES TO gearstock_app;
