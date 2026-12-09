CREATE TABLE IF NOT EXISTS gearstock_tenant_tiers (
  org_id TEXT PRIMARY KEY,
  tier TEXT NOT NULL CHECK (tier IN ('shared','enterprise')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_gearstock_tenant_tiers_tier
  ON gearstock_tenant_tiers (tier);
CREATE TABLE IF NOT EXISTS gearstock_invitations (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  org_id TEXT NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE,
  role TEXT NOT NULL CHECK (role = 'member'),
  invited_by_user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  accepted_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_gearstock_invites_org_email
  ON gearstock_invitations (org_id,email,accepted_at);








