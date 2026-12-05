import {Client} from "pg";
function requiredUrl():string{
 const value=process.env.NEON_APP_DATABASE_URL_DEV;
 if(!value)throw new Error("Set NEON_APP_DATABASE_URL_DEV to a dedicated test Neon branch using the non-owner gearstock_app role.");
 return value;
}
async function main():Promise<void>{
 const client=new Client({connectionString:requiredUrl(),application_name:"gearstock-step-21-tenant-isolation-test"});
 await client.connect();
 const orgA="tenant-test-a-"+crypto.randomUUID();
 const orgB="tenant-test-b-"+crypto.randomUUID();
 const partA=crypto.randomUUID(),partB=crypto.randomUUID();
 try{
  await client.query("BEGIN");
  const role=await client.query("SELECT rolbypassrls,rolsuper FROM pg_roles WHERE rolname=current_user");
  if(role.rows[0]?.rolbypassrls||role.rows[0]?.rolsuper)throw new Error("Test URL must use a non-owner, non-superuser role without BYPASSRLS.");
  await client.query("SELECT set_config('app.tenant_id',$1,true)",[orgA]);
  await client.query("INSERT INTO parts(org_id,part_id,sku,part_name,standard_cost,reorder_point,reorder_quantity) VALUES($1,$2,$3,'Tenant A test part',1,1,1)",[orgA,partA,"TENANT-A-"+partA.slice(0,8)]);
  await client.query("INSERT INTO stock_balances(org_id,part_id,on_hand,reserved,incoming) VALUES($1,$2,7,0,0)",[orgA,partA]);
  await client.query("SELECT set_config('app.tenant_id',$1,true)",[orgB]);
  await client.query("INSERT INTO parts(org_id,part_id,sku,part_name,standard_cost,reorder_point,reorder_quantity) VALUES($1,$2,$3,'Tenant B test part',1,1,1)",[orgB,partB,"TENANT-B-"+partB.slice(0,8)]);
  await client.query("INSERT INTO stock_balances(org_id,part_id,on_hand,reserved,incoming) VALUES($1,$2,13,0,0)",[orgB,partB]);
  const aFromB=await client.query("SELECT part_id FROM parts WHERE part_id=$1",[partA]);
  const bFromB=await client.query("SELECT part_id FROM parts WHERE part_id=$1",[partB]);
  if(aFromB.rowCount!==0||bFromB.rowCount!==1)throw new Error("Tenant B could not see exactly its own part.");
  const updateAFromB=await client.query("UPDATE stock_balances SET on_hand=999 WHERE part_id=$1",[partA]);
  if(updateAFromB.rowCount!==0)throw new Error("Tenant B modified Tenant A's stock balance.");
  await client.query("SELECT set_config('app.tenant_id',$1,true)",[orgA]);
  const bFromA=await client.query("SELECT part_id FROM parts WHERE part_id=$1",[partB]);
  const aFromA=await client.query("SELECT part_id FROM parts WHERE part_id=$1",[partA]);
  if(bFromA.rowCount!==0||aFromA.rowCount!==1)throw new Error("Tenant A could not see exactly its own part.");
  const aStock=await client.query("SELECT on_hand FROM stock_balances WHERE part_id=$1",[partA]);
  if(Number(aStock.rows[0]?.on_hand)!==7)throw new Error("Tenant A's stock balance changed unexpectedly.");
  await client.query("ROLLBACK");
  console.log("PASS: two-tenant part and stock isolation; cross-tenant read/update were blocked.");
 }catch(error){
  await client.query("ROLLBACK").catch(()=>undefined);
  throw error;
 }finally{
  await client.end();
 }
}
main().catch(error=>{console.error(error instanceof Error?error.stack:error);process.exitCode=1;});
