import {config} from "dotenv";
import {Client} from "pg";

config({path:".migration.env"});

function requiredEnvironment(name:string):string {
  const value=process.env[name]?.trim();
  if(!value) throw new Error("Set "+name+" before running the GearStock demo-seed check.");
  return value;
}
const url=requiredEnvironment("NEON_APP_DATABASE_URL_DEV");
const orgA=requiredEnvironment("GEARSTOCK_DEMO_ORG_A_ID");
const orgB=requiredEnvironment("GEARSTOCK_DEMO_ORG_B_ID");
if(orgA===orgB) throw new Error("The demo-seed check requires two distinct organization IDs.");

function assert(condition:unknown,message:string):asserts condition {
  if(!condition) throw new Error(message);
}

async function inspectTenant(client:Client,orgId:string,expectedOnHand:number,hiddenPartId:string):Promise<void> {
  await client.query("SELECT set_config('app.tenant_id',$1,true)",[orgId]);
  const counts=await client.query(
    `SELECT
      (SELECT count(*)::int FROM parts) AS parts,
      (SELECT count(*)::int FROM suppliers) AS suppliers,
      (SELECT count(*)::int FROM supplier_parts) AS offers,
      (SELECT count(*)::int FROM stock_movements) AS movements`,
  );
  const row=counts.rows[0];
  assert(Number(row.parts)===3,"Expected exactly three seeded parts for tenant "+orgId+".");
  assert(Number(row.suppliers)===1,"Expected exactly one seeded supplier for tenant "+orgId+".");
  assert(Number(row.offers)===3,"Expected exactly three supplier offers for tenant "+orgId+".");
  assert(Number(row.movements)===3,"Expected exactly three idempotent opening stock movements for tenant "+orgId+".");

  const brakePads=await client.query(
    "SELECT b.on_hand FROM stock_balances b JOIN parts p ON p.org_id=b.org_id AND p.part_id=b.part_id WHERE p.sku='BRK-101'",
  );
  assert(brakePads.rowCount===1&&Number(brakePads.rows[0].on_hand)===expectedOnHand,
    "Unexpected BRK-101 stock quantity for tenant "+orgId+".");

  const hidden=await client.query("SELECT part_id FROM parts WHERE part_id=$1",[hiddenPartId]);
  assert(hidden.rowCount===0,"Tenant "+orgId+" can see another tenant's demo-only part.");
}

async function main():Promise<void> {
  const client=new Client({connectionString:url,application_name:"gearstock-step-21-demo-seed-test"});
  await client.connect();
  try {
    const role=await client.query(
      "SELECT current_user,rolsuper,rolbypassrls,rolcreatedb,rolcreaterole,rolreplication,rolinherit FROM pg_roles WHERE rolname=current_user",
    );
    const flags=role.rows[0];
    assert(flags&&flags.current_user==="gearstock_app","Demo-seed test must use gearstock_app.");
    assert(!flags.rolsuper&&!flags.rolbypassrls&&!flags.rolcreatedb&&!flags.rolcreaterole&&!flags.rolreplication&&!flags.rolinherit,
      "Demo-seed test runtime role must remain least-privilege.");

    await client.query("BEGIN");
    await inspectTenant(client,orgA,4,"demo-battery");
    await inspectTenant(client,orgB,15,"demo-air-filter");
    await client.query("ROLLBACK");
    console.log("PASS: demo seed created three parts, supplier offers and ledger rows per shop; tenant visibility is isolated and seeding is idempotent.");
  } catch(error) {
    await client.query("ROLLBACK").catch(()=>undefined);
    throw error;
  } finally {
    await client.end();
  }
}

main().catch(error=>{
  console.error(error instanceof Error?error.stack:error);
  process.exitCode=1;
});
