CREATE TABLE IF NOT EXISTS public.order_imports (
  org_id TEXT NOT NULL,
  import_id TEXT NOT NULL,
  started_by TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued','processing','completed','completed_with_errors','refused','failed','queue_failed')),
  total_rows INTEGER NOT NULL CHECK (total_rows BETWEEN 1 AND 5000),
  processed_rows INTEGER NOT NULL DEFAULT 0 CHECK (processed_rows >= 0),
  imported_rows INTEGER NOT NULL DEFAULT 0 CHECK (imported_rows >= 0),
  failed_rows INTEGER NOT NULL DEFAULT 0 CHECK (failed_rows >= 0),
  failure_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, import_id)
);

CREATE TABLE IF NOT EXISTS public.order_import_rows (
  org_id TEXT NOT NULL,
  import_id TEXT NOT NULL,
  row_number INTEGER NOT NULL CHECK (row_number >= 2),
  order_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('processing','imported','failed')),
  error_reason TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, import_id, row_number),
  FOREIGN KEY (org_id, import_id)
    REFERENCES public.order_imports(org_id, import_id)
    ON DELETE CASCADE
);

ALTER TABLE public.order_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_imports FORCE ROW LEVEL SECURITY;
CREATE POLICY order_imports_tenant_isolation ON public.order_imports
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

ALTER TABLE public.order_import_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_import_rows FORCE ROW LEVEL SECURITY;
CREATE POLICY order_import_rows_tenant_isolation ON public.order_import_rows
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

CREATE INDEX IF NOT EXISTS idx_order_imports_org_created
  ON public.order_imports(org_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_import_rows_org_status
  ON public.order_import_rows(org_id, import_id, status, row_number);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.order_imports TO gearstock_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.order_import_rows TO gearstock_app;
