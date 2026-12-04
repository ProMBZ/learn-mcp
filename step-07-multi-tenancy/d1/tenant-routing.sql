CREATE TABLE IF NOT EXISTS gearstock_tenant_tiers (
  org_id TEXT PRIMARY KEY,
  tier TEXT NOT NULL CHECK (tier IN ('shared','enterprise')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_gearstock_tenant_tiers_tier
  ON gearstock_tenant_tiers (tier);