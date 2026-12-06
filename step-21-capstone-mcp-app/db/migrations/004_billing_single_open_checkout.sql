-- Prevent two unfinished Stripe subscription checkouts for the same company.
CREATE UNIQUE INDEX IF NOT EXISTS idx_billing_one_open_checkout_per_org
  ON public.billing_checkout_sessions(org_id)
  WHERE status='open';
