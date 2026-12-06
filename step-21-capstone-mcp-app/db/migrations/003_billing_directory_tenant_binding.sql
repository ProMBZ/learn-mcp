-- Tighten SECURITY DEFINER Stripe directory writes to the authenticated tenant transaction.
-- The global lookup functions remain available to the webhook router by opaque Stripe ID.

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
  IF p_org_id IS DISTINCT FROM current_setting('app.tenant_id',true) THEN
    RAISE EXCEPTION 'Stripe checkout directory tenant context does not match the requested company'
      USING ERRCODE = '42501';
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
  IF p_org_id IS DISTINCT FROM current_setting('app.tenant_id',true) THEN
    RAISE EXCEPTION 'Stripe customer directory tenant context does not match the requested company'
      USING ERRCODE = '42501';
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
