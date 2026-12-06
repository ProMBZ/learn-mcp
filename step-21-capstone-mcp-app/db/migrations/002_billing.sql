BEGIN;

CREATE TABLE IF NOT EXISTS public.billing_plans (
  plan_key TEXT PRIMARY KEY CHECK (plan_key IN ('free','pro','team')),
  display_name TEXT NOT NULL,
  monthly_tool_limit INTEGER NOT NULL CHECK (monthly_tool_limit > 0)
);
INSERT INTO public.billing_plans(plan_key,display_name,monthly_tool_limit) VALUES
  ('free','Free',500),
  ('pro','Pro',10000),
  ('team','Team',50000)
ON CONFLICT(plan_key) DO UPDATE SET
  display_name=EXCLUDED.display_name,
  monthly_tool_limit=EXCLUDED.monthly_tool_limit;

CREATE TABLE IF NOT EXISTS public.company_billing (
  org_id TEXT PRIMARY KEY,
  plan_key TEXT NOT NULL REFERENCES public.billing_plans(plan_key),
  status TEXT NOT NULL CHECK (status IN ('active','past_due')),
  stripe_customer_id TEXT UNIQUE,
  stripe_subscription_id TEXT,
  last_stripe_event_created BIGINT NOT NULL DEFAULT 0,
  current_period_end TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.billing_checkout_sessions (
  org_id TEXT NOT NULL,
  session_id TEXT NOT NULL UNIQUE,
  plan_key TEXT NOT NULL REFERENCES public.billing_plans(plan_key),
  stripe_price_id TEXT NOT NULL,
  created_by TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','completed','expired')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ,
  PRIMARY KEY(org_id,session_id)
);

CREATE TABLE IF NOT EXISTS public.stripe_webhook_events (
  event_id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  event_created BIGINT NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.company_billing ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_billing FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.company_billing
  USING (org_id=current_setting('app.tenant_id',true))
  WITH CHECK (org_id=current_setting('app.tenant_id',true));

ALTER TABLE public.billing_checkout_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_checkout_sessions FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.billing_checkout_sessions
  USING (org_id=current_setting('app.tenant_id',true))
  WITH CHECK (org_id=current_setting('app.tenant_id',true));

ALTER TABLE public.stripe_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stripe_webhook_events FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.stripe_webhook_events
  USING (org_id=current_setting('app.tenant_id',true))
  WITH CHECK (org_id=current_setting('app.tenant_id',true));

CREATE INDEX IF NOT EXISTS idx_billing_checkout_org_created
  ON public.billing_checkout_sessions(org_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_billing_events_org_created
  ON public.stripe_webhook_events(org_id,event_created DESC);

-- Stripe webhooks arrive without a user token. These narrow SECURITY DEFINER
-- functions map opaque Stripe identifiers to an existing tenant without
-- granting the runtime role direct access to the global routing directory.
CREATE TABLE IF NOT EXISTS public.billing_checkout_directory (
  session_id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.billing_customer_directory (
  stripe_customer_id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
REVOKE ALL ON public.billing_checkout_directory FROM PUBLIC, gearstock_app;
REVOKE ALL ON public.billing_customer_directory FROM PUBLIC, gearstock_app;

CREATE OR REPLACE FUNCTION public.lookup_billing_org_for_checkout(p_session_id TEXT)
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT org_id FROM public.billing_checkout_directory WHERE session_id=p_session_id
$$;

CREATE OR REPLACE FUNCTION public.lookup_billing_org_for_customer(p_customer_id TEXT)
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT org_id FROM public.billing_customer_directory WHERE stripe_customer_id=p_customer_id
$$;

CREATE OR REPLACE FUNCTION public.record_billing_checkout_directory(p_session_id TEXT,p_org_id TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF p_session_id IS NULL OR length(p_session_id)>255 OR p_org_id IS NULL OR length(p_org_id)>255 THEN
    RAISE EXCEPTION 'Invalid billing checkout directory key';
  END IF;
  INSERT INTO public.billing_checkout_directory(session_id,org_id)
  VALUES(p_session_id,p_org_id)
  ON CONFLICT(session_id) DO NOTHING;
  IF NOT EXISTS (
    SELECT 1 FROM public.billing_checkout_directory
    WHERE session_id=p_session_id AND org_id=p_org_id
  ) THEN
    RAISE EXCEPTION 'Billing checkout session is already bound to another company';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_billing_customer_directory(p_customer_id TEXT,p_org_id TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF p_customer_id IS NULL OR length(p_customer_id)>255 OR p_org_id IS NULL OR length(p_org_id)>255 THEN
    RAISE EXCEPTION 'Invalid billing customer directory key';
  END IF;
  INSERT INTO public.billing_customer_directory(stripe_customer_id,org_id)
  VALUES(p_customer_id,p_org_id)
  ON CONFLICT(stripe_customer_id) DO NOTHING;
  IF NOT EXISTS (
    SELECT 1 FROM public.billing_customer_directory
    WHERE stripe_customer_id=p_customer_id AND org_id=p_org_id
  ) THEN
    RAISE EXCEPTION 'Stripe customer is already bound to another company';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.lookup_billing_org_for_checkout(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.lookup_billing_org_for_customer(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.record_billing_checkout_directory(TEXT,TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.record_billing_customer_directory(TEXT,TEXT) FROM PUBLIC;

GRANT SELECT ON public.billing_plans TO gearstock_app;
GRANT SELECT,INSERT,UPDATE ON public.company_billing TO gearstock_app;
GRANT SELECT,INSERT,UPDATE ON public.billing_checkout_sessions TO gearstock_app;
GRANT SELECT,INSERT ON public.stripe_webhook_events TO gearstock_app;
GRANT EXECUTE ON FUNCTION public.lookup_billing_org_for_checkout(TEXT) TO gearstock_app;
GRANT EXECUTE ON FUNCTION public.lookup_billing_org_for_customer(TEXT) TO gearstock_app;
GRANT EXECUTE ON FUNCTION public.record_billing_checkout_directory(TEXT,TEXT) TO gearstock_app;
GRANT EXECUTE ON FUNCTION public.record_billing_customer_directory(TEXT,TEXT) TO gearstock_app;

COMMIT;
