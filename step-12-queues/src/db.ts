import {env} from "cloudflare:workers";
import {Client} from "pg";
import type {TenantContext} from "./types";

export async function withTenantDatabase<T>(
 tenant:TenantContext,
 operation:(client:Client)=>Promise<T>,
):Promise<T>{
 const binding=tenant.tier==="enterprise"?env.HYPERDRIVE_ENTERPRISE:env.HYPERDRIVE_SHARED;
 const client=new Client({connectionString:binding.connectionString,application_name:"gearstock-step-12"});
 client.on("error",error=>console.error("Tenant Postgres client error:",error.message));
 await client.connect();
 try{
  await client.query("BEGIN");
  await client.query("SELECT set_config('app.tenant_id',$1,true)",[tenant.orgId]);
  try{const result=await operation(client);await client.query("COMMIT");return result;}
  catch(error){await client.query("ROLLBACK");throw error;}
 }finally{
  await client.end().catch((error:unknown)=>console.error("Tenant DB close failed:",error instanceof Error?error.message:"unknown error"));
 }
}