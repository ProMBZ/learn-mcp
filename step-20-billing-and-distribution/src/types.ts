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

export interface EventDispatchMessage {
  tenant: TenantEnvelope;
  tier: TenantTier;
  eventNo: string;
  eventId: string;
}

export type BusinessEventName = "order.created" | "sales.threshold_reached";

export interface BusinessEvent extends Record<string, unknown> {
  eventId: string;
  name: BusinessEventName;
  timestamp: string;
  data: Record<string, unknown>;
  cursor: string;
}

export interface SalesReportWorkflowParams {
  tenant: TenantEnvelope;
  runId: string;
  periodStart: string;
  periodEnd: string;
  requiresConfirmation: boolean;
}

export interface SalesReportSummary {
  periodStart: string;
  periodEnd: string;
  currency: string;
  totals: {
    revenue: number;
    orders: number;
    units: number;
  };
  monthly: Array<{
    month: string;
    revenue: number;
    orders: number;
    units: number;
  }>;
  topProducts: Array<{
    productId: string;
    name: string;
    revenue: number;
    units: number;
  }>;
  topCustomers: Array<{
    customerId: string;
    name: string;
    revenue: number;
    orders: number;
  }>;
  statusCounts: Record<string, number>;
}

export interface SalesReportWorkflowResult {
  status: "published" | "refused" | "expired" | "cancelled";
  runId: string;
  reportId?: string;
  reason?: string;
  summary?: SalesReportSummary;
}

export interface Env {
  ASSETS: Fetcher;
  AUTH_DB: D1Database;
  SETTINGS: KVNamespace;
  HYPERDRIVE_SHARED: Hyperdrive;
  HYPERDRIVE_ENTERPRISE: Hyperdrive;
  AI: Ai;
  USER_STATE: DurableObjectNamespace;
  COMPANY_EVENTS: DurableObjectNamespace;
  COMPANY_USAGE: DurableObjectNamespace;
  ORDER_IMPORTS: Queue<OrderImportMessage>;
  EVENTS_DISPATCH: Queue<EventDispatchMessage>;
  SALES_REPORT: Workflow<SalesReportWorkflowParams>;
  BETTER_AUTH_SECRET: string;
  REQUEST_STATE_HMAC_SECRET: string;
  AUTH_BASE_URL: string;
  MCP_RESOURCE: string;
  PUBLIC_BASE_URL: string;
  EMBEDDING_MODE: string;
  STRIPE_SECRET_KEY: string;
  STRIPE_WEBHOOK_SECRET: string;
  STRIPE_PRICE_PRO: string;
  STRIPE_PRICE_TEAM: string;
  DISTRIBUTION_MODE: "private" | "public";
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
