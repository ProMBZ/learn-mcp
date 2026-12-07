export interface Env {
  ASSETS: Fetcher;
  AUTH_DB: D1Database;
  BETTER_AUTH_SECRET: string;
  AUTH_BASE_URL: string;
  MCP_RESOURCE: string;
  NEON_DATABASE_URL: string;
}
export interface AuthenticatedUser {
  userId: string;
  orgId: string;
  role: "owner" | "admin" | "member";
}
export const ORG_CLAIM = "https://gearstock.app/claims/org_id";
