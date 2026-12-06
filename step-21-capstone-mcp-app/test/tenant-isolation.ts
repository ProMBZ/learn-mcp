import {Client} from "pg";

const BUSINESS_TABLES=[
 "parts","suppliers","supplier_parts","stock_balances","purchase_orders",
 "purchase_order_lines","purchase_order_approvals","shop_settings",
 "stock_movements","gearstock_write_rate_limits",
 "company_billing","billing_checkout_sessions","stripe_webhook_events",
];

function requiredUrl():string{
 const value=process.env.NEON_APP_DATABASE_URL_DEV;
 if(!value||value.includes("REPLACE_WITH")||value==="postgresql://...") {
  throw new Error("Set NEON_APP_DATABASE_URL_DEV to a dedicated disposable Neon branch using the non-owner gearstock_app role.");
 }
 return value;
}
function assert(condition:unknown,message:string):asserts condition{
 if(!condition)throw new Error(message);
}
async function expectUniqueViolation(client:Client,name:string,operation:()=>Promise<unknown>):Promise<void>{
 await client.query("SAVEPOINT "+name);
 try{
  await operation();
  await client.query("ROLLBACK TO SAVEPOINT "+name);
  throw new Error("Expected unique constraint to reject "+name+".");
 }catch(error){
  await client.query("ROLLBACK TO SAVEPOINT "+name);
  if((error as {code?:string}).code!=="23505")throw error;
 }
}

async function expectRlsViolation(client:Client,name:string,operation:()=>Promise<unknown>):Promise<void>{
 await client.query("SAVEPOINT "+name);
 try {
  await operation();
  await client.query("ROLLBACK TO SAVEPOINT "+name);
  throw new Error("Expected PostgreSQL RLS WITH CHECK to reject "+name+".");
 } catch(error) {
  await client.query("ROLLBACK TO SAVEPOINT "+name);
  if((error as {code?:string}).code!=="42501")throw error;
 }
}

async function main():Promise<void>{
 const client=new Client({connectionString:requiredUrl(),application_name:"gearstock-step-21-tenant-isolation-test"});
 await client.connect();
 const orgA="tenant-test-a-"+crypto.randomUUID();
 const orgB="tenant-test-b-"+crypto.randomUUID();
 const partA=crypto.randomUUID(),partB=crypto.randomUUID();
 const sessionA="cs_test_"+crypto.randomUUID().replace(/-/g,"");
 const sessionB="cs_test_"+crypto.randomUUID().replace(/-/g,"");
 const eventA="evt_test_"+crypto.randomUUID().replace(/-/g,"");
 const eventB="evt_test_"+crypto.randomUUID().replace(/-/g,"");
 try{
  const role=await client.query(
   "SELECT current_user,rolsuper,rolbypassrls,rolcreatedb,rolcreaterole,rolreplication,rolinherit FROM pg_roles WHERE rolname=current_user",
  );
  const flags=role.rows[0];
  assert(flags,"Could not inspect the connected PostgreSQL role.");
  assert(flags.current_user==="gearstock_app","Tenant test must connect as gearstock_app, not an admin account.");
  assert(!flags.rolsuper&&!flags.rolbypassrls&&!flags.rolcreatedb&&!flags.rolcreaterole&&!flags.rolreplication&&!flags.rolinherit,
   "Runtime role must be non-superuser, NOBYPASSRLS, NOINHERIT and have no database/role administration privileges.");

  const memberships=await client.query(
   "SELECT count(*)::int AS count FROM pg_auth_members WHERE member=(SELECT oid FROM pg_roles WHERE rolname=current_user)",
  );
  assert(Number(memberships.rows[0]?.count)===0,"Runtime role must not inherit or be able to SET ROLE into another database role.");

  const owned=await client.query(
   "SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') AND c.relowner=(SELECT oid FROM pg_roles WHERE rolname=current_user)",
  );
  assert(owned.rowCount===0,"Runtime role must not own any public table.");

  const rls=await client.query(
   "SELECT c.relname,c.relrowsecurity,c.relforcerowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname=ANY($1::text[]) AND c.relkind IN ('r','p')",
   [BUSINESS_TABLES],
  );
  assert(rls.rowCount===BUSINESS_TABLES.length,"One or more expected inventory tables are missing.");
  for(const table of rls.rows) {
   assert(table.relrowsecurity&&table.relforcerowsecurity,"RLS and FORCE RLS must both be enabled on "+table.relname+".");
  }

  const policies=await client.query(
   "SELECT tablename,qual,with_check FROM pg_policies WHERE schemaname='public' AND tablename=ANY($1::text[])",
   [BUSINESS_TABLES],
  );
  assert(policies.rowCount===BUSINESS_TABLES.length,"Every inventory table must have exactly one tenant policy.");
  for(const policy of policies.rows) {
   const qual=String(policy.qual??"").toLowerCase();
   const check=String(policy.with_check??"").toLowerCase();
   assert(qual.includes("app.tenant_id")&&check.includes("app.tenant_id"),
    "Both USING and WITH CHECK must enforce app.tenant_id on "+policy.tablename+".");
  }

  await client.query("BEGIN");
  await client.query("SELECT set_config('app.tenant_id',$1,true)",[orgA]);
  await client.query(
   "INSERT INTO parts(org_id,part_id,sku,part_name,standard_cost,reorder_point,reorder_quantity) VALUES($1,$2,$3,'Tenant A test part',1,1,1)",
   [orgA,partA,"TENANT-A-"+partA.slice(0,8)],
  );
  await client.query("INSERT INTO stock_balances(org_id,part_id,on_hand,reserved,incoming) VALUES($1,$2,7,0,0)",[orgA,partA]);
  await client.query("INSERT INTO company_billing(org_id,plan_key,status) VALUES($1,'free','active')",[orgA]);
  await client.query("INSERT INTO billing_checkout_sessions(org_id,session_id,plan_key,stripe_price_id,created_by) VALUES($1,$2,'pro','price_test_pro','test-user-a')",[orgA,sessionA]);
  await expectUniqueViolation(client,"duplicate_open_checkout",()=>client.query(
   "INSERT INTO billing_checkout_sessions(org_id,session_id,plan_key,stripe_price_id,created_by) VALUES($1,$2,'team','price_test_team','test-user-a')",
   [orgA,sessionB],
  ));
  await client.query("INSERT INTO stripe_webhook_events(event_id,org_id,event_created) VALUES($1,$2,100)",[eventA,orgA]);

  await client.query("SELECT set_config('app.tenant_id',$1,true)",[orgB]);
  await client.query(
   "INSERT INTO parts(org_id,part_id,sku,part_name,standard_cost,reorder_point,reorder_quantity) VALUES($1,$2,$3,'Tenant B test part',1,1,1)",
   [orgB,partB,"TENANT-B-"+partB.slice(0,8)],
  );
  await client.query("INSERT INTO stock_balances(org_id,part_id,on_hand,reserved,incoming) VALUES($1,$2,13,0,0)",[orgB,partB]);
  await client.query("INSERT INTO company_billing(org_id,plan_key,status) VALUES($1,'free','active')",[orgB]);
  await client.query("INSERT INTO billing_checkout_sessions(org_id,session_id,plan_key,stripe_price_id,created_by) VALUES($1,$2,'team','price_test_team','test-user-b')",[orgB,sessionB]);
  await client.query("INSERT INTO stripe_webhook_events(event_id,org_id,event_created) VALUES($1,$2,200)",[eventB,orgB]);

  const aFromB=await client.query("SELECT part_id FROM parts WHERE part_id=$1",[partA]);
  const bFromB=await client.query("SELECT part_id FROM parts WHERE part_id=$1",[partB]);
  assert(aFromB.rowCount===0&&bFromB.rowCount===1,"Tenant B must see its own part and must not see Tenant A's part.");
  const billingAFromB=await client.query("SELECT org_id FROM company_billing WHERE org_id=$1",[orgA]);
  const checkoutAFromB=await client.query("SELECT session_id FROM billing_checkout_sessions WHERE session_id=$1",[sessionA]);
  const eventAFromB=await client.query("SELECT event_id FROM stripe_webhook_events WHERE event_id=$1",[eventA]);
  assert(billingAFromB.rowCount===0&&checkoutAFromB.rowCount===0&&eventAFromB.rowCount===0,
   "Tenant B must not read Tenant A's plan, checkout session or webhook records.");

  const updateAFromB=await client.query("UPDATE stock_balances SET on_hand=999 WHERE part_id=$1",[partA]);
  const deleteAFromB=await client.query("DELETE FROM parts WHERE part_id=$1",[partA]);
  assert(updateAFromB.rowCount===0&&deleteAFromB.rowCount===0,"Tenant B must not update or delete Tenant A's records.");
  const billingUpdateA=await client.query("UPDATE company_billing SET plan_key='team' WHERE org_id=$1",[orgA]);
  const checkoutDeleteA=await client.query("DELETE FROM billing_checkout_sessions WHERE session_id=$1",[sessionA]);
  const eventUpdateA=await client.query("UPDATE stripe_webhook_events SET event_created=999 WHERE event_id=$1",[eventA]);
  assert(billingUpdateA.rowCount===0&&checkoutDeleteA.rowCount===0&&eventUpdateA.rowCount===0,
   "Tenant B must not update or delete Tenant A's billing records.");

  await expectRlsViolation(client,"cross_tenant_billing_insert",()=>client.query(
   "INSERT INTO company_billing(org_id,plan_key,status) VALUES($1,'free','active')",[orgA],
  ));
  await expectRlsViolation(client,"cross_tenant_checkout_insert",()=>client.query(
   "INSERT INTO billing_checkout_sessions(org_id,session_id,plan_key,stripe_price_id,created_by) VALUES($1,$2,'pro','price_test_pro','attacker')",
   [orgA,"cs_test_"+crypto.randomUUID().replace(/-/g,"")],
  ));
  await expectRlsViolation(client,"cross_tenant_webhook_insert",()=>client.query(
   "INSERT INTO stripe_webhook_events(event_id,org_id,event_created) VALUES($1,$2,300)",
   ["evt_test_"+crypto.randomUUID().replace(/-/g,""),orgA],
  ));
  await expectRlsViolation(client,"cross_tenant_insert",()=>client.query(
   "INSERT INTO parts(org_id,part_id,sku,part_name,standard_cost,reorder_point,reorder_quantity) VALUES($1,$2,$3,'Forbidden tenant A insert',1,1,1)",
   [orgA,crypto.randomUUID(),"CROSS-"+crypto.randomUUID().slice(0,8)],
  ));
  await expectRlsViolation(client,"cross_tenant_org_change",()=>client.query(
   "UPDATE parts SET org_id=$1 WHERE part_id=$2",[orgA,partB],
  ));

  await client.query("SELECT set_config('app.tenant_id',$1,true)",[orgA]);
  const bFromA=await client.query("SELECT part_id FROM parts WHERE part_id=$1",[partB]);
  const aFromA=await client.query("SELECT part_id FROM parts WHERE part_id=$1",[partA]);
  assert(bFromA.rowCount===0&&aFromA.rowCount===1,"Tenant A must see its own part and must not see Tenant B's part.");
  const aStock=await client.query("SELECT on_hand FROM stock_balances WHERE part_id=$1",[partA]);
  assert(Number(aStock.rows[0]?.on_hand)===7,"Tenant A's stock balance must remain unchanged.");
  const billingA=await client.query("SELECT plan_key FROM company_billing WHERE org_id=$1",[orgA]);
  assert(billingA.rows[0]?.plan_key==="free"&&billingA.rowCount===1,
   "Tenant A must retain its own free billing plan.");
  await client.query("SELECT set_config('app.tenant_id',$1,true)",[orgB]);
  const billingB=await client.query("SELECT plan_key FROM company_billing WHERE org_id=$1",[orgB]);
  assert(billingB.rows[0]?.plan_key==="free"&&billingB.rowCount===1,
   "Tenant B must retain its own free billing plan.");
  await client.query("SELECT set_config('app.tenant_id',$1,true)",[orgA]);

  await client.query("SELECT set_config('app.tenant_id','',true)");
  const unscoped=await client.query("SELECT part_id FROM parts");
  const unscopedBilling=await client.query("SELECT org_id FROM company_billing");
  assert(unscoped.rowCount===0&&unscopedBilling.rowCount===0,"A request without tenant context must not read inventory or billing rows.");
  await expectRlsViolation(client,"global_checkout_directory_direct_read",()=>client.query("SELECT session_id FROM billing_checkout_directory LIMIT 1"));

  await client.query("SELECT set_config('app.tenant_id',$1,true)",[orgB]);
  await expectRlsViolation(client,"cross_tenant_checkout_directory_write",()=>client.query(
   "SELECT public.record_billing_checkout_directory($1,$2)",[sessionA,orgA],
  ));
  await expectRlsViolation(client,"cross_tenant_customer_directory_write",()=>client.query(
   "SELECT public.record_billing_customer_directory($1,$2)",["cus_test_"+crypto.randomUUID().replace(/-/g,""),orgA],
  ));

  await client.query("SELECT set_config('app.tenant_id',$1,true)",[orgA]);
  await client.query("SELECT public.record_billing_checkout_directory($1,$2)",[sessionA,orgA]);
  const customerA="cus_test_"+crypto.randomUUID().replace(/-/g,"");
  await client.query("SELECT public.record_billing_customer_directory($1,$2)",[customerA,orgA]);
  const mapped=await client.query("SELECT public.lookup_billing_org_for_checkout($1) AS org_id",[sessionA]);
  const mappedCustomer=await client.query("SELECT public.lookup_billing_org_for_customer($1) AS org_id",[customerA]);
  assert(mapped.rows[0]?.org_id===orgA&&mappedCustomer.rows[0]?.org_id===orgA,
   "The narrow SECURITY DEFINER lookup functions must return the tenant that registered each Stripe identifier.");

  await client.query("ROLLBACK");
  console.log("PASS: runtime role least privilege, forced RLS on all inventory and billing tables, cross-tenant read/update/delete/insert protection, protected Stripe routing directory and unscoped access denial.");
 }catch(error){
  await client.query("ROLLBACK").catch(()=>undefined);
  throw error;
 }finally{
  await client.end();
 }
}
main().catch(error=>{console.error(error instanceof Error?error.stack:error);process.exitCode=1;});
