import {config} from "dotenv";
import {Client} from "pg";

config({path:".migration.env"});

type ShopSeed={orgId:string;label:"A"|"B";supplierName:string;parts:Array<{id:string;sku:string;name:string;manufacturer:string;cost:number;onHand:number;reorderPoint:number;reorderQuantity:number}>};

const shops:ShopSeed[]=[
  {orgId:process.env.GEARSTOCK_DEMO_ORG_A_ID??"",label:"A",supplierName:"Northstar Parts Supply",parts:[
    {id:"demo-brake-pads",sku:"BRK-101",name:"Ceramic brake pad set",manufacturer:"Northstar",cost:39.95,onHand:4,reorderPoint:8,reorderQuantity:20},
    {id:"demo-oil-filter",sku:"FLT-220",name:"Engine oil filter",manufacturer:"Northstar",cost:7.5,onHand:32,reorderPoint:12,reorderQuantity:24},
    {id:"demo-air-filter",sku:"FLT-310",name:"Cabin air filter",manufacturer:"RoadPro",cost:12.25,onHand:6,reorderPoint:10,reorderQuantity:18},
  ]},
  {orgId:process.env.GEARSTOCK_DEMO_ORG_B_ID??"",label:"B",supplierName:"Summit Automotive Wholesale",parts:[
    {id:"demo-brake-pads",sku:"BRK-101",name:"Ceramic brake pad set",manufacturer:"Summit",cost:42.5,onHand:15,reorderPoint:8,reorderQuantity:16},
    {id:"demo-oil-filter",sku:"FLT-220",name:"Engine oil filter",manufacturer:"Summit",cost:8.25,onHand:5,reorderPoint:12,reorderQuantity:30},
    {id:"demo-battery",sku:"BAT-440",name:"12V replacement battery",manufacturer:"VoltWorks",cost:89,onHand:2,reorderPoint:3,reorderQuantity:6},
  ]},
];

function required(name:string):string {
  const value=process.env[name]?.trim();
  if(!value||value==="postgresql://..."||value.includes("REPLACE_WITH")) throw new Error("Set "+name+" in .migration.env.");
  return value;
}

async function seedShop(client:Client,shop:ShopSeed):Promise<void> {
  await client.query("BEGIN");
  try {
    await client.query("SELECT set_config('app.tenant_id',$1,true)",[shop.orgId]);
    await client.query(
      "INSERT INTO suppliers(org_id,supplier_id,supplier_name,contact_email,status) VALUES($1,'demo-supplier',$2,$3,'active') ON CONFLICT(org_id,supplier_id) DO UPDATE SET supplier_name=EXCLUDED.supplier_name,contact_email=EXCLUDED.contact_email,status='active'",
      [shop.orgId,shop.supplierName,"orders@example.invalid"],
    );
    await client.query(
      "INSERT INTO shop_settings(org_id,currency,supplier_terms,reorder_buffer_days,approval_threshold) VALUES($1,'USD','Demo supplier reference only. Confirm price, stock, delivery and returns before any real purchase.',3,500) ON CONFLICT(org_id) DO NOTHING",
      [shop.orgId],
    );

    for(const part of shop.parts) {
      await client.query(
        "INSERT INTO parts(org_id,part_id,sku,part_name,manufacturer,description,unit,standard_cost,reorder_point,reorder_quantity,is_active) VALUES($1,$2,$3,$4,$5,'Synthetic GearStock demonstration record','each',$6,$7,$8,true) ON CONFLICT(org_id,part_id) DO UPDATE SET sku=EXCLUDED.sku,part_name=EXCLUDED.part_name,manufacturer=EXCLUDED.manufacturer,standard_cost=EXCLUDED.standard_cost,reorder_point=EXCLUDED.reorder_point,reorder_quantity=EXCLUDED.reorder_quantity,is_active=true",
        [shop.orgId,part.id,part.sku,part.name,part.manufacturer,part.cost,part.reorderPoint,part.reorderQuantity],
      );
      await client.query(
        "INSERT INTO stock_balances(org_id,part_id,on_hand,reserved,incoming) VALUES($1,$2,$3,0,0) ON CONFLICT(org_id,part_id) DO UPDATE SET on_hand=EXCLUDED.on_hand,reserved=0,incoming=0,updated_at=now()",
        [shop.orgId,part.id,part.onHand],
      );
      await client.query(
        "INSERT INTO supplier_parts(org_id,supplier_id,part_id,supplier_sku,unit_price,currency,available_quantity,lead_time_days) VALUES($1,'demo-supplier',$2,$3,$4,'USD',100,2) ON CONFLICT(org_id,supplier_id,part_id) DO UPDATE SET supplier_sku=EXCLUDED.supplier_sku,unit_price=EXCLUDED.unit_price,available_quantity=EXCLUDED.available_quantity,lead_time_days=EXCLUDED.lead_time_days,updated_at=now()",
        [shop.orgId,part.id,"SUP-"+part.sku,part.cost+2.5],
      );
      await client.query(
        "INSERT INTO stock_movements(org_id,movement_id,part_id,movement_type,quantity_delta,reason,created_by) VALUES($1,$2,$3,'receipt',$4,'Synthetic opening demo count','gearstock-demo-seed') ON CONFLICT(org_id,movement_id) DO NOTHING",
        [shop.orgId,"demo-opening-"+part.id,part.id,part.onHand],
      );
    }
    const draftPart=shop.parts[0];
    const draftQuantity=draftPart.reorderQuantity;
    const draftUnitPrice=draftPart.cost+2.5;
    await client.query(
      "INSERT INTO purchase_orders(org_id,po_id,supplier_id,status,created_by,notes,currency,total) VALUES($1,'demo-po-001','demo-supplier','draft','gearstock-demo-seed','Synthetic draft for widget verification; not approved or sent.','USD',$2) ON CONFLICT(org_id,po_id) DO UPDATE SET supplier_id=EXCLUDED.supplier_id,status='draft',approved_by=NULL,approved_at=NULL,created_by=EXCLUDED.created_by,notes=EXCLUDED.notes,currency='USD',total=EXCLUDED.total,updated_at=now()",
      [shop.orgId,draftUnitPrice*draftQuantity],
    );
    await client.query(
      "INSERT INTO purchase_order_lines(org_id,po_id,line_number,part_id,quantity_ordered,quantity_received,unit_price,currency) VALUES($1,'demo-po-001',1,$2,$3,0,$4,'USD') ON CONFLICT(org_id,po_id,part_id) DO UPDATE SET quantity_ordered=EXCLUDED.quantity_ordered,quantity_received=0,unit_price=EXCLUDED.unit_price,currency='USD'",
      [shop.orgId,draftPart.id,draftQuantity,draftUnitPrice],
    );
    await client.query("COMMIT");
  } catch(error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

async function main():Promise<void> {
  const target=(process.argv[2]??"dev").toUpperCase();
  if(!["DEV","STAGING","PRODUCTION"].includes(target)) throw new Error("Environment must be dev, staging or production.");
  const orgA=shops[0].orgId,orgB=shops[1].orgId;
  const singleOrgId=process.env.GEARSTOCK_DEMO_ORG_ID?.trim();
  if(singleOrgId&&!/^[A-Za-z0-9_-]{8,100}$/.test(singleOrgId)) {
    throw new Error("GEARSTOCK_DEMO_ORG_ID is not a valid organization ID.");
  }
  if(!singleOrgId&&!orgA||!singleOrgId&&!orgB||!singleOrgId&&orgA===orgB) {
    throw new Error("Set two distinct, real Better Auth organization IDs in GEARSTOCK_DEMO_ORG_A_ID and GEARSTOCK_DEMO_ORG_B_ID. Create each through its own test account first.");
  }
  const url=required("NEON_APP_DATABASE_URL_"+target);
  const client=new Client({connectionString:url,application_name:"gearstock-step-21-demo-seed-"+target.toLowerCase()});
  await client.connect();
  try {
    const role=await client.query(
      "SELECT current_user,rolsuper,rolbypassrls,rolcreatedb,rolcreaterole,rolreplication,rolinherit FROM pg_roles WHERE rolname=current_user",
    );
    const flags=role.rows[0];
    if(!flags||flags.current_user!=="gearstock_app"||flags.rolsuper||flags.rolbypassrls||flags.rolcreatedb||flags.rolcreaterole||flags.rolreplication||flags.rolinherit) {
      throw new Error("Demo seeding must use the non-owner gearstock_app runtime role with no elevated privileges, not the Neon admin role.");
    }
    if(singleOrgId){
      await seedShop(client,{...shops[0],orgId:singleOrgId});
      console.log("PASS: seeded synthetic inventory for the explicitly selected GearStock shop.");
    } else {
      await seedShop(client,shops[0]);
      await seedShop(client,shops[1]);
      console.log("PASS: seeded synthetic inventory for two separate authenticated shop tenants.");
    }
  } finally {
    await client.end();
  }
}

main().catch(error=>{console.error(error instanceof Error?error.stack:error);process.exitCode=1;});
