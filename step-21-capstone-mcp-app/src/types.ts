export type ShopRole="manager"|"staff";
export interface Env{
 AUTH_DB:D1Database;
 HYPERDRIVE_SHARED:Hyperdrive;
 COMPANY_USAGE:DurableObjectNamespace;
 BETTER_AUTH_SECRET:string;
 REQUEST_STATE_HMAC_SECRET:string;
 AUTH_BASE_URL:string;
 MCP_RESOURCE:string;
 PUBLIC_BASE_URL:string;
 STRIPE_SECRET_KEY:string;
 STRIPE_WEBHOOK_SECRET:string;
 STRIPE_PRICE_PRO:string;
 STRIPE_PRICE_TEAM:string;
 DISTRIBUTION_MODE:"private"|"public";
}
export interface TenantContext{userId:string;orgId:string;role:ShopRole;requestId:string;}
export const ORG_CLAIM="https://gearstock.app/claims/org_id";
