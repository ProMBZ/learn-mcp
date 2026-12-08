export type TenantTier = "shared" | "enterprise";

export interface ImportCsvRow {
  rowNumber: number;
  values: string[];
}

export interface OrderImportMessage {
  tenant: TenantEnvelope;
  importId: string;
  rows: ImportCsvRow[];
}

export interface Env {
  ASSETS: Fetcher;
  AUTH_DB: D1Database;
  SETTINGS: KVNamespace;
  HYPERDRIVE_SHARED: Hyperdrive;
  HYPERDRIVE_ENTERPRISE: Hyperdrive;
  AI: Ai;
  USER_STATE: DurableObjectNamespace;
  ORDER_IMPORTS: Queue<OrderImportMessage>;
  BETTER_AUTH_SECRET: string;
  AUTH_BASE_URL: string;
  MCP_RESOURCE: string;
  PUBLIC_BASE_URL: string;
  EMBEDDING_MODE: string;
}

export interface TenantContext {
  userId: string;
  orgId: string;
  role: "owner" | "admin" | "member";
  tier: TenantTier;
  requestId: string;
}

export interface TenantEnvelope {
  orgId: string;
  userId: string;
  requestId: string;
}

export const ORG_CLAIM = "https://gearstock.app/claims/org_id";
