ALTER TABLE public.report_runs
  DROP CONSTRAINT IF EXISTS report_runs_status_check;

ALTER TABLE public.report_runs
  ADD CONSTRAINT report_runs_status_check
  CHECK (status IN (
    'queued','running','awaiting_confirmation','awaiting_approval',
    'published','refused','expired','failed','cancelled'
  ));

CREATE INDEX IF NOT EXISTS idx_report_runs_awaiting_confirmation
  ON public.report_runs(org_id, run_id, started_by)
  WHERE status='awaiting_confirmation';
