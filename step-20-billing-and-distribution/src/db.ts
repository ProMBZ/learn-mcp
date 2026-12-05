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
  const client=new Client({connectionString:binding.connectionString,application_name:"gearstock-step-20"});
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

 
async function withBillingBootstrap<T>(operation:(client:Client)=>Promise<T>):Promise<T>{
 const client=new Client({connectionString:env.HYPERDRIVE_SHARED.connectionString,application_name:"gearstock-step-20-billing-bootstrap"});
 client.on("error",error=>console.error("Billing bootstrap Postgres client error:",error.name));
 await client.connect();
 try{return await operation(client);}
 finally{await client.end().catch((error:unknown)=>console.error("Billing bootstrap close failed:",error instanceof Error?error.name:"unknown"));}
}
async function lookupBillingDirectory(functionName:"lookup_billing_org_for_checkout"|"lookup_billing_org_for_customer",value:string):Promise<string|null>{
 if(!value||value.length>255)throw new Error("A valid Stripe identifier is required.");
 return withBillingBootstrap(async(client)=>{
  const result=await client.query("SELECT public."+functionName+"($1) AS org_id",[value]);
  const orgId=result.rows[0]?.org_id;
  return typeof orgId==="string"&&orgId.length>0?orgId:null;
 });
}
export function lookupBillingOrgByCheckoutSession(sessionId:string):Promise<string|null>{
 return lookupBillingDirectory("lookup_billing_org_for_checkout",sessionId);
}
export function lookupBillingOrgByCustomer(customerId:string):Promise<string|null>{
 return lookupBillingDirectory("lookup_billing_org_for_customer",customerId);
}
export function recordBillingCheckoutDirectory(sessionId:string,orgId:string):Promise<void>{
 return withBillingBootstrap(async(client)=>{await client.query("SELECT public.record_billing_checkout_directory($1,$2)",[sessionId,orgId]);});
}
export function recordBillingCustomerDirectory(customerId:string,orgId:string):Promise<void>{
 return withBillingBootstrap(async(client)=>{await client.query("SELECT public.record_billing_customer_directory($1,$2)",[customerId,orgId]);});
}
