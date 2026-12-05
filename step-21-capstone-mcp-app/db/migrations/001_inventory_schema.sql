
CREATE TABLE IF NOT EXISTS public.parts (
 org_id TEXT NOT NULL,part_id TEXT NOT NULL,sku TEXT NOT NULL,part_name TEXT NOT NULL,
 manufacturer TEXT,description TEXT,unit TEXT NOT NULL DEFAULT 'each',
 standard_cost NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK(standard_cost>=0),
 reorder_point INTEGER NOT NULL DEFAULT 0 CHECK(reorder_point>=0),
 reorder_quantity INTEGER NOT NULL DEFAULT 0 CHECK(reorder_quantity>=0),
 is_active BOOLEAN NOT NULL DEFAULT TRUE,created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),PRIMARY KEY(org_id,part_id),UNIQUE(org_id,sku)
);
CREATE TABLE IF NOT EXISTS public.suppliers (
 org_id TEXT NOT NULL,supplier_id TEXT NOT NULL,supplier_name TEXT NOT NULL,contact_email TEXT,
 contact_phone TEXT,status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY(org_id,supplier_id)
);
CREATE TABLE IF NOT EXISTS public.supplier_parts (
 org_id TEXT NOT NULL,supplier_id TEXT NOT NULL,part_id TEXT NOT NULL,supplier_sku TEXT,
 unit_price NUMERIC(12,2) NOT NULL CHECK(unit_price>=0),currency CHAR(3) NOT NULL DEFAULT 'USD',
 available_quantity INTEGER NOT NULL DEFAULT 0 CHECK(available_quantity>=0),
 lead_time_days INTEGER NOT NULL DEFAULT 0 CHECK(lead_time_days>=0),updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY(org_id,supplier_id,part_id),
 FOREIGN KEY(org_id,supplier_id) REFERENCES public.suppliers(org_id,supplier_id),
 FOREIGN KEY(org_id,part_id) REFERENCES public.parts(org_id,part_id)
);
CREATE TABLE IF NOT EXISTS public.stock_balances (
 org_id TEXT NOT NULL,part_id TEXT NOT NULL,on_hand INTEGER NOT NULL DEFAULT 0 CHECK(on_hand>=0),
 reserved INTEGER NOT NULL DEFAULT 0 CHECK(reserved>=0),incoming INTEGER NOT NULL DEFAULT 0 CHECK(incoming>=0),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),PRIMARY KEY(org_id,part_id),
 FOREIGN KEY(org_id,part_id) REFERENCES public.parts(org_id,part_id),CHECK(reserved<=on_hand)
);
CREATE TABLE IF NOT EXISTS public.purchase_orders (
 org_id TEXT NOT NULL,po_id TEXT NOT NULL,supplier_id TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','approved','partially_received','received','cancelled')),
 created_by TEXT NOT NULL,approved_by TEXT,approved_at TIMESTAMPTZ,notes TEXT,
 currency CHAR(3) NOT NULL DEFAULT 'USD',total NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK(total>=0),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY(org_id,po_id),FOREIGN KEY(org_id,supplier_id) REFERENCES public.suppliers(org_id,supplier_id),
 CHECK((status='approved' AND approved_by IS NOT NULL AND approved_at IS NOT NULL) OR status<>'approved')
);
CREATE TABLE IF NOT EXISTS public.purchase_order_lines (
 org_id TEXT NOT NULL,po_id TEXT NOT NULL,line_number INTEGER NOT NULL,part_id TEXT NOT NULL,
 quantity_ordered INTEGER NOT NULL CHECK(quantity_ordered>0),
 quantity_received INTEGER NOT NULL DEFAULT 0 CHECK(quantity_received>=0 AND quantity_received<=quantity_ordered),
 unit_price NUMERIC(12,2) NOT NULL CHECK(unit_price>=0),currency CHAR(3) NOT NULL DEFAULT 'USD',
 PRIMARY KEY(org_id,po_id,line_number),UNIQUE(org_id,po_id,part_id),
 FOREIGN KEY(org_id,po_id) REFERENCES public.purchase_orders(org_id,po_id),
 FOREIGN KEY(org_id,part_id) REFERENCES public.parts(org_id,part_id)
);
CREATE TABLE IF NOT EXISTS public.purchase_order_approvals (
 org_id TEXT NOT NULL,approval_id TEXT NOT NULL,po_id TEXT NOT NULL,approved_by TEXT NOT NULL,
 approved_at TIMESTAMPTZ NOT NULL DEFAULT now(),PRIMARY KEY(org_id,approval_id),UNIQUE(org_id,po_id),
 FOREIGN KEY(org_id,po_id) REFERENCES public.purchase_orders(org_id,po_id)
);
CREATE TABLE IF NOT EXISTS public.shop_settings (
 org_id TEXT PRIMARY KEY,currency CHAR(3) NOT NULL DEFAULT 'USD',
 supplier_terms TEXT NOT NULL DEFAULT 'Confirm current stock, price, delivery window and return conditions with the supplier before placing an order.',
 reorder_buffer_days INTEGER NOT NULL DEFAULT 3 CHECK(reorder_buffer_days BETWEEN 0 AND 90),
 approval_threshold NUMERIC(14,2) NOT NULL DEFAULT 500 CHECK(approval_threshold>=0),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.stock_movements (
 org_id TEXT NOT NULL,movement_id TEXT NOT NULL,part_id TEXT NOT NULL,
 movement_type TEXT NOT NULL CHECK(movement_type IN ('receipt','usage','adjustment','po_receipt')),
 quantity_delta INTEGER NOT NULL CHECK(quantity_delta<>0),reason TEXT NOT NULL,created_by TEXT NOT NULL,
 source_po_id TEXT,created_at TIMESTAMPTZ NOT NULL DEFAULT now(),PRIMARY KEY(org_id,movement_id),
 FOREIGN KEY(org_id,part_id) REFERENCES public.parts(org_id,part_id),
 FOREIGN KEY(org_id,source_po_id) REFERENCES public.purchase_orders(org_id,po_id)
);
CREATE INDEX IF NOT EXISTS idx_stock_movements_org_part_time ON public.stock_movements(org_id,part_id,created_at DESC);

CREATE TABLE IF NOT EXISTS public.gearstock_write_rate_limits (
 org_id TEXT NOT NULL,user_id TEXT NOT NULL,used_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_parts_org_name ON public.parts(org_id,lower(part_name));
CREATE INDEX IF NOT EXISTS idx_parts_org_sku ON public.parts(org_id,lower(sku));
CREATE INDEX IF NOT EXISTS idx_supplier_parts_org_part ON public.supplier_parts(org_id,part_id,unit_price);
CREATE INDEX IF NOT EXISTS idx_stock_balances_org_updated ON public.stock_balances(org_id,updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_purchase_orders_org_status ON public.purchase_orders(org_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_rate_limits_org_user_time ON public.gearstock_write_rate_limits(org_id,user_id,used_at DESC);

DO $$
DECLARE table_name TEXT;
BEGIN
 FOREACH table_name IN ARRAY ARRAY['parts','suppliers','supplier_parts','stock_balances','purchase_orders',
 'purchase_order_lines','purchase_order_approvals','shop_settings','stock_movements','gearstock_write_rate_limits']
 LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',table_name);
  EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',table_name);
  EXECUTE format('CREATE POLICY tenant_isolation ON public.%I USING (org_id=current_setting(''app.tenant_id'',true)) WITH CHECK (org_id=current_setting(''app.tenant_id'',true))',table_name);
 END LOOP;
END $$;

GRANT USAGE ON SCHEMA public TO gearstock_app;
GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO gearstock_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT,INSERT,UPDATE,DELETE ON TABLES TO gearstock_app;

