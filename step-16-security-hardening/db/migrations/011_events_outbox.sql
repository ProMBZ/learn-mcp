CREATE TABLE IF NOT EXISTS public.business_events (
  org_id TEXT NOT NULL,
  event_no BIGSERIAL NOT NULL,
  event_id UUID NOT NULL,
  event_name TEXT NOT NULL CHECK (event_name IN ('order.created','sales.threshold_reached')),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  payload JSONB NOT NULL,
  PRIMARY KEY (org_id,event_no),
  UNIQUE (org_id,event_id)
);

CREATE TABLE IF NOT EXISTS public.event_outbox (
  org_id TEXT NOT NULL,
  event_id UUID NOT NULL,
  queued_at TIMESTAMPTZ,
  dead_lettered_at TIMESTAMPTZ,
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id,event_id),
  FOREIGN KEY (org_id,event_id)
    REFERENCES public.business_events(org_id,event_id)
    ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.monthly_threshold_notices (
  org_id TEXT NOT NULL,
  period_month DATE NOT NULL,
  event_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id,period_month),
  UNIQUE (org_id,event_id)
);

ALTER TABLE public.business_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_events FORCE ROW LEVEL SECURITY;
CREATE POLICY business_events_tenant_isolation ON public.business_events
  USING (org_id=current_setting('app.tenant_id',true))
  WITH CHECK (org_id=current_setting('app.tenant_id',true));

ALTER TABLE public.event_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_outbox FORCE ROW LEVEL SECURITY;
CREATE POLICY event_outbox_tenant_isolation ON public.event_outbox
  USING (org_id=current_setting('app.tenant_id',true))
  WITH CHECK (org_id=current_setting('app.tenant_id',true));

ALTER TABLE public.monthly_threshold_notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_threshold_notices FORCE ROW LEVEL SECURITY;
CREATE POLICY monthly_threshold_notices_tenant_isolation ON public.monthly_threshold_notices
  USING (org_id=current_setting('app.tenant_id',true))
  WITH CHECK (org_id=current_setting('app.tenant_id',true));

CREATE INDEX IF NOT EXISTS idx_business_events_org_name_no
  ON public.business_events(org_id,event_name,event_no DESC);
CREATE INDEX IF NOT EXISTS idx_business_events_org_created
  ON public.business_events(org_id,occurred_at DESC,event_no DESC);
CREATE INDEX IF NOT EXISTS idx_event_outbox_unqueued
  ON public.event_outbox(org_id,created_at)
  WHERE queued_at IS NULL AND dead_lettered_at IS NULL;

GRANT SELECT,INSERT,UPDATE,DELETE ON public.business_events TO gearstock_app;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.event_outbox TO gearstock_app;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.monthly_threshold_notices TO gearstock_app;
GRANT USAGE,SELECT ON SEQUENCE public.business_events_event_no_seq TO gearstock_app;
