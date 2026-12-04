import {env} from "cloudflare:workers";
import {Client} from "pg";
import type {AuthenticatedUser} from "./types";

export async function withTenantDatabase<T>(user:AuthenticatedUser,operation:(client:Client)=>Promise<T>):Promise<T>{
 const client=new Client({connectionString:env.HYPERDRIVE.connectionString,application_name:"gearstock-step-06"});
 client.on("error",error=>console.error("Hyperdrive client error:",error.message));
 await client.connect();
 try{
  await client.query("BEGIN");
  await client.query("SELECT set_config('app.tenant_id',$1,true)",[user.orgId]);
  try{const value=await operation(client);await client.query("COMMIT");return value;}
  catch(error){await client.query("ROLLBACK");throw error;}
 }finally{
  await client.end().catch((error:unknown)=>console.error("Hyperdrive close failed:",error instanceof Error?error.message:"unknown error"));
 }
}