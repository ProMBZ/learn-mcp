import {env} from "cloudflare:workers";
import {Client} from "pg";
import type {TenantContext} from "./types";
import {withSpan} from "./observability";

export async function withTenantDatabase<T>(
 tenant:TenantContext,
 operation:(client:Client)=>Promise<T>,
):Promise<T>{
 return withSpan("neon.tenant_transaction",{
  "db.system":"postgresql",
  "db.operation":"tenant_transaction",
  "gearstock.company_id":tenant.orgId,
  "gearstock.tenant_tier":tenant.tier,
  "gearstock.request_id":tenant.requestId
 },async()=>{
  const binding=tenant.tier==="enterprise"?env.HYPERDRIVE_ENTERPRISE:env.HYPERDRIVE_SHARED;
  const client=new Client({connectionString:binding.connectionString,application_name:"gearstock-step-17"});
  client.on("error",error=>console.error("Tenant Postgres client error:",error.name));
  await client.connect();
  try{
   await client.query("BEGIN");
   await client.query("SELECT set_config('app.tenant_id',$1,true)",[tenant.orgId]);
   try{
    const result=await operation(client);
    await client.query("COMMIT");
    return result;
   }catch(error){
    await client.query("ROLLBACK");
    throw error;
   }
  }finally{
   await client.end().catch((error:unknown)=>console.error("Tenant DB close failed:",error instanceof Error?error.name:"unknown"));
  }
 });
}
