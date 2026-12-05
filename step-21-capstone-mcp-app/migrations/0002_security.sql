CREATE TABLE IF NOT EXISTS gearstock_action_confirmations (
  confirmation_id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  tool_name TEXT NOT NULL,
  args_hash TEXT NOT NULL CHECK (length(args_hash) = 64),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  consumed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_action_confirmations_expiry ON gearstock_action_confirmations(expires_at);
CREATE INDEX IF NOT EXISTS idx_action_confirmations_owner ON gearstock_action_confirmations(org_id,user_id,tool_name);
CREATE TABLE IF NOT EXISTS gearstock_tool_audit (
  audit_id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  tool_name TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  duration_ms INTEGER NOT NULL CHECK (duration_ms >= 0),
  outcome TEXT NOT NULL CHECK (outcome IN ('success','error','input_required','thrown')),
  error_type TEXT
);
CREATE INDEX IF NOT EXISTS idx_tool_audit_company_time ON gearstock_tool_audit(org_id,occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_tool_audit_user_time ON gearstock_tool_audit(org_id,user_id,occurred_at DESC);
