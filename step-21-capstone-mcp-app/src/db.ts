import {env} from "cloudflare:workers";
import {Client} from "pg";
import type {TenantContext} from "./types";
import {withSpan} from "./observability";
export async function withTenantDatabase<T>(tenant:TenantContext,operation:(client:Client)=>Promise<T>):Promise<T>{
 return withSpan("neon.inventory_tenant_transaction",{
  "db.system":"postgresql","db.operation":"tenant_transaction",
  "gearstock.company_id":tenant.orgId,"gearstock.request_id":tenant.requestId
 },async()=>{
  const client=new Client({connectionString:env.HYPERDRIVE_SHARED.connectionString,application_name:"gearstock-inventory-step-21"});
  client.on("error",error=>console.error("Inventory Postgres client error:",error.name));
  await client.connect();
  try{
   await client.query("BEGIN");
   await client.query("SELECT set_config('app.tenant_id',$1,true)",[tenant.orgId]);
   try{const result=await operation(client);await client.query("COMMIT");return result;}
   catch(error){await client.query("ROLLBACK");throw error;}
  }finally{await client.end().catch((error:unknown)=>console.error("Inventory DB close failed:",error instanceof Error?error.name:"unknown"));}
 });
}
/** A transaction-scoped advisory lock makes the per-user write limit race-safe. */
export async function consumeWriteRateLimit(tenant:TenantContext,max=20,windowSeconds=60):Promise<{allowed:boolean;retryAfterSeconds:number}>{
 return withTenantDatabase(tenant,async(client)=>{
  const lockKey=tenant.orgId+":"+tenant.userId;
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",[lockKey]);
  await client.query("DELETE FROM gearstock_write_rate_limits WHERE org_id=$1 AND user_id=$2 AND used_at < now()-($3::int * interval '1 second')",[tenant.orgId,tenant.userId,windowSeconds]);
  const result=await client.query(
   "SELECT count(*)::int AS used,extract(epoch FROM (min(used_at)+($3::int * interval '1 second')-now()))::int AS retry_after FROM gearstock_write_rate_limits WHERE org_id=$1 AND user_id=$2",
   [tenant.orgId,tenant.userId,windowSeconds]
  );
  const used=Number(result.rows[0]?.used??0);
  if(used>=max)return {allowed:false,retryAfterSeconds:Math.max(1,Number(result.rows[0]?.retry_after??1))};
  await client.query("INSERT INTO gearstock_write_rate_limits(org_id,user_id,used_at) VALUES($1,$2,now())",[tenant.orgId,tenant.userId]);
  return {allowed:true,retryAfterSeconds:0};
 });
}
