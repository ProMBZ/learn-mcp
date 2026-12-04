import {config} from "dotenv";
import {Client} from "pg";
config({path:".dev.vars"});
const connectionString=process.env.TEST_DATABASE_URL;
if(!connectionString)throw new Error("Set TEST_DATABASE_URL to the gearstock_app connection on a disposable Neon test branch.");
const client=new Client({connectionString,application_name:"gearstock-step-06-rls-matrix"});
client.on("error",error=>console.error("RLS matrix client error:",error.message));
async function main():Promise<void>{
 await client.connect();
 try{
  await client.query("BEGIN");
  await client.query("SELECT set_config('app.tenant_id',$1,true)",["demo-org"]);
  const own=await client.query("SELECT count(*)::int AS count FROM orders");
  if(Number(own.rows[0]?.count??0)<1)throw new Error("Expected demo-org to see seeded orders.");
  const cross=await client.query("SELECT count(*)::int AS count FROM orders WHERE org_id <> $1",["demo-org"]);
  if(Number(cross.rows[0]?.count??0)!==0)throw new Error("Tenant A read another company's orders.");
  let blocked=false;
  try{await client.query("INSERT INTO customers(org_id,customer_id,customer_name,email,city) VALUES($1,$2,$3,$4,$5)",["other-org","rls-probe","RLS Probe","probe@example.test","New York"]);}
  catch{blocked=true;}
  if(!blocked)throw new Error("RLS allowed a cross-company insert.");
  await client.query("ROLLBACK");
  console.log("PASS: own rows visible; other-tenant rows and writes blocked.");
 }catch(error){await client.query("ROLLBACK").catch(()=>undefined);throw error;}
 finally{await client.end();}
}
main().catch(error=>{console.error(error instanceof Error?error.stack:error);process.exitCode=1;});