CREATE TABLE IF NOT EXISTS public.report_runs (
  org_id TEXT NOT NULL,
  run_id UUID NOT NULL,
  started_by TEXT NOT NULL,
  approved_by TEXT,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN (
    'queued','running','awaiting_approval','published','refused','expired','failed','cancelled'
  )),
  stage TEXT NOT NULL DEFAULT 'queued',
  report_data JSONB,
  report_id UUID,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, run_id),
  CHECK (period_start < period_end)
);

CREATE TABLE IF NOT EXISTS public.sales_reports (
  org_id TEXT NOT NULL,
  report_id UUID NOT NULL,
  run_id UUID NOT NULL,
  created_by TEXT NOT NULL,
  approved_by TEXT NOT NULL,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  report_data JSONB NOT NULL,
  published_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, report_id),
  UNIQUE (org_id, run_id),
  FOREIGN KEY (org_id, run_id)
    REFERENCES public.report_runs(org_id, run_id)
    ON DELETE RESTRICT,
  CHECK (period_start < period_end)
);

ALTER TABLE public.report_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.report_runs FORCE ROW LEVEL SECURITY;
CREATE POLICY report_runs_tenant_isolation ON public.report_runs
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

ALTER TABLE public.sales_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_reports FORCE ROW LEVEL SECURITY;
CREATE POLICY sales_reports_tenant_isolation ON public.sales_reports
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

CREATE INDEX IF NOT EXISTS idx_report_runs_org_starter_created
  ON public.report_runs(org_id, started_by, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sales_reports_org_published
  ON public.sales_reports(org_id, published_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.report_runs TO gearstock_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sales_reports TO gearstock_app;
