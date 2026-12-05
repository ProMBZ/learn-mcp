DO $$
DECLARE table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['customers','categories','products','orders','order_items']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',table_name);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',table_name);
    EXECUTE format('CREATE POLICY tenant_isolation ON public.%I USING (org_id = current_setting(''app.tenant_id'',true)) WITH CHECK (org_id = current_setting(''app.tenant_id'',true))',table_name);
  END LOOP;
END $$;
ALTER TABLE staging.flat_sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE staging.flat_sales FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON staging.flat_sales
  USING (org_id=current_setting('app.tenant_id',true))
  WITH CHECK (org_id=current_setting('app.tenant_id',true));
CREATE INDEX IF NOT EXISTS idx_orders_org_date_order ON public.orders(org_id,order_date DESC,order_id DESC);
CREATE INDEX IF NOT EXISTS idx_items_org_order ON public.order_items(org_id,order_id);
-- Create gearstock_app separately in Neon first. It must not own these tables or have BYPASSRLS.
GRANT USAGE ON SCHEMA public,staging TO gearstock_app;
GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO gearstock_app;
GRANT SELECT ON ALL TABLES IN SCHEMA staging TO gearstock_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT,INSERT,UPDATE,DELETE ON TABLES TO gearstock_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA staging GRANT SELECT ON TABLES TO gearstock_app;
