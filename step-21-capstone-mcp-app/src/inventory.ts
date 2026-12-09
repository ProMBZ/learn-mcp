import {withTenantDatabase} from "./db";
import {calculateReorderQuantity,rankSupplierOffers,type SupplierOffer} from "./inventory-math";
import type {TenantContext} from "./types";

type DbRow=Record<string,unknown>;
function number(value:unknown):number{return Number(value??0);}
function businessText(value:unknown):string{return typeof value==="string"?value:"";}
function requiredText(value:string,name:string,max=180):string{
 const result=value.trim();
 if(!result||result.length>max)throw new Error(name+" is required and must be no longer than "+max+" characters.");
 return result;
}
function positiveInteger(value:number,name:string):number{
 if(!Number.isSafeInteger(value)||value<=0)throw new Error(name+" must be a positive whole number.");
 return value;
}
function poNumber(poId:string):string{
 const value=poId.trim();
 const suffix=value.split(/[-_]/).pop()||value.slice(-6);
 return "PO-"+suffix.toUpperCase();
}
function partRow(row:DbRow){
 return {partId:businessText(row.part_id),sku:businessText(row.sku),partName:businessText(row.part_name),
  manufacturer:businessText(row.manufacturer),unit:businessText(row.unit),standardCost:number(row.standard_cost),
  reorderPoint:number(row.reorder_point),reorderQuantity:number(row.reorder_quantity)};
}
function supplierOffer(row:DbRow):SupplierOffer{
 return {supplierId:businessText(row.supplier_id),supplierName:businessText(row.supplier_name),
  unitPrice:number(row.unit_price),currency:businessText(row.currency).trim(),availableQuantity:number(row.available_quantity),
  leadTimeDays:number(row.lead_time_days)};
}

export async function searchParts(tenant:TenantContext,query:string,limit=30){
 const q=query.trim();
 if(q.length<2||q.length>120)throw new Error("Search at least two characters and no more than 120.");
 const tokens=[...new Set(q.toLowerCase().split(/\s+/).map(token=>token.endsWith("s")&&token.length>3?token.slice(0,-1):token).filter(Boolean))];
 return withTenantDatabase(tenant,async(client)=>{
  const tokenClauses=tokens.map((_,index)=>{
   const parameter="$"+(2+index);
   return "(p.sku ILIKE "+parameter+" OR p.part_name ILIKE "+parameter+" OR COALESCE(p.manufacturer,'') ILIKE "+parameter+")";
  }).join(" AND ");
  const limitParameter="$"+(2+tokens.length);
  const result=await client.query(
   "SELECT p.part_id,p.sku,p.part_name,p.manufacturer,p.unit,p.standard_cost,p.reorder_point,p.reorder_quantity "+
   "FROM parts p WHERE p.org_id=$1 AND p.is_active=true AND "+tokenClauses+" ORDER BY p.part_name LIMIT "+limitParameter,
   [tenant.orgId,...tokens.map(token=>"%"+token+"%"),Math.max(1,Math.min(50,limit))]
  );
  return result.rows.map(row=>partRow(row as DbRow));
 });
}
export async function getStockLevels(tenant:TenantContext,input:{partId?:string;lowOnly?:boolean;query?:string}={}){
 return withTenantDatabase(tenant,async(client)=>{
  const result=await client.query(
   "SELECT p.part_id,p.sku,p.part_name,p.manufacturer,p.unit,p.standard_cost,p.reorder_point,p.reorder_quantity,"+
   "COALESCE(b.on_hand,0)::int AS on_hand,COALESCE(b.reserved,0)::int AS reserved,COALESCE(b.incoming,0)::int AS incoming,"+
   "GREATEST(COALESCE(b.on_hand,0)-COALESCE(b.reserved,0),0)::int AS available,"+
   "(COALESCE(b.on_hand,0)-COALESCE(b.reserved,0)+COALESCE(b.incoming,0))::int AS projected,"+
   "(COALESCE(b.on_hand,0)-COALESCE(b.reserved,0)+COALESCE(b.incoming,0)<p.reorder_point) AS low_stock "+
   "FROM parts p LEFT JOIN stock_balances b ON b.org_id=p.org_id AND b.part_id=p.part_id "+
   "WHERE p.org_id=$1 AND p.is_active=true AND ($2::text IS NULL OR p.part_id=$2) "+
   "AND ($3::boolean=false OR COALESCE(b.on_hand,0)-COALESCE(b.reserved,0)+COALESCE(b.incoming,0)<p.reorder_point) "+
   "AND ($4::text IS NULL OR p.sku ILIKE $4 OR p.part_name ILIKE $4 OR COALESCE(p.manufacturer,'') ILIKE $4) "+
   "ORDER BY low_stock DESC,p.part_name LIMIT 100",
   [tenant.orgId,input.partId??null,input.lowOnly===true,input.query?("%"+input.query.trim()+"%"):null]
  );
  return result.rows.map(row=>{
   const value=row as DbRow;
   return {...partRow(value),onHand:number(value.on_hand),reserved:number(value.reserved),incoming:number(value.incoming),
    available:number(value.available),projected:number(value.projected),lowStock:value.low_stock===true};
  });
 });
}
export async function recordStockMovement(tenant:TenantContext,input:{partId:string;movementType:"receipt"|"usage"|"adjustment";quantityDelta:number;reason:string}){
 const reason=requiredText(input.reason,"A reason",500);
 if(!Number.isSafeInteger(input.quantityDelta)||input.quantityDelta===0)throw new Error("Quantity change must be a non-zero whole number.");
 if(input.movementType==="receipt"&&input.quantityDelta<0)throw new Error("A receipt must add stock.");
 if(input.movementType==="usage"&&input.quantityDelta>0)throw new Error("Part usage must reduce stock.");
 return withTenantDatabase(tenant,async(client)=>{
  await client.query("INSERT INTO stock_balances(org_id,part_id,on_hand,reserved,incoming) VALUES($1,$2,0,0,0) ON CONFLICT(org_id,part_id) DO NOTHING",[tenant.orgId,input.partId]);
  const current=await client.query("SELECT on_hand,reserved FROM stock_balances WHERE org_id=$1 AND part_id=$2 FOR UPDATE",[tenant.orgId,input.partId]);
  if(!current.rowCount)throw new Error("Part was not found in this shop.");
  const onHand=number(current.rows[0].on_hand),reserved=number(current.rows[0].reserved);
  const next=onHand+input.quantityDelta;
  if(next<reserved)throw new Error("This movement would reduce on-hand stock below the quantity already reserved.");
  await client.query("UPDATE stock_balances SET on_hand=$3,updated_at=now() WHERE org_id=$1 AND part_id=$2",[tenant.orgId,input.partId,next]);
  const movementId=crypto.randomUUID();
  await client.query(
   "INSERT INTO stock_movements(org_id,movement_id,part_id,movement_type,quantity_delta,reason,created_by) VALUES($1,$2,$3,$4,$5,$6,$7)",
   [tenant.orgId,movementId,input.partId,input.movementType,input.quantityDelta,reason,tenant.userId]
  );
  return {movementId,partId:input.partId,movementType:input.movementType,quantityDelta:input.quantityDelta,onHand:next,reserved};
 });
}
export async function listSuppliers(tenant:TenantContext,query=""){
 return withTenantDatabase(tenant,async(client)=>{
  const result=await client.query(
   "SELECT s.supplier_id,s.supplier_name,s.contact_email,s.contact_phone,s.status,count(sp.part_id)::int AS offered_parts "+
   "FROM suppliers s LEFT JOIN supplier_parts sp ON sp.org_id=s.org_id AND sp.supplier_id=s.supplier_id "+
   "WHERE s.org_id=$1 AND ($2::text='' OR s.supplier_name ILIKE $3) "+
   "GROUP BY s.org_id,s.supplier_id ORDER BY s.supplier_name LIMIT 100",
   [tenant.orgId,query.trim(),"%"+query.trim()+"%"]
  );
  return result.rows.map(row=>({supplierId:businessText(row.supplier_id),supplierName:businessText(row.supplier_name),
   contactEmail:businessText(row.contact_email),contactPhone:businessText(row.contact_phone),status:businessText(row.status),offeredParts:number(row.offered_parts)}));
 });
}
export async function addSupplier(tenant:TenantContext,input:{supplierName:string;contactEmail?:string;contactPhone?:string}){
 const supplierName=requiredText(input.supplierName,"Supplier name",160);
 return withTenantDatabase(tenant,async(client)=>{
  const supplierId=crypto.randomUUID();
  await client.query(
   "INSERT INTO suppliers(org_id,supplier_id,supplier_name,contact_email,contact_phone) VALUES($1,$2,$3,$4,$5)",
   [tenant.orgId,supplierId,supplierName,input.contactEmail?.trim()||null,input.contactPhone?.trim()||null]
  );
  return {supplierId,supplierName,status:"active"};
 });
}
export async function updateSupplierOffer(tenant:TenantContext,input:{supplierId:string;partId:string;supplierSku?:string;unitPrice:number;currency:string;availableQuantity:number;leadTimeDays:number}){
 if(!Number.isFinite(input.unitPrice)||input.unitPrice<0)throw new Error("Unit price must be zero or greater.");
 if(!Number.isSafeInteger(input.availableQuantity)||input.availableQuantity<0)throw new Error("Available quantity must be a non-negative whole number.");
 if(!Number.isSafeInteger(input.leadTimeDays)||input.leadTimeDays<0||input.leadTimeDays>365)throw new Error("Lead time must be between 0 and 365 days.");
 const currency=input.currency.trim().toUpperCase();
 if(!/^[A-Z]{3}$/.test(currency))throw new Error("Currency must be a three-letter ISO code.");
 return withTenantDatabase(tenant,async(client)=>{
  const result=await client.query(
   "INSERT INTO supplier_parts(org_id,supplier_id,part_id,supplier_sku,unit_price,currency,available_quantity,lead_time_days,updated_at) "+
   "SELECT $1,$2,$3,$4,$5,$6,$7,$8,now() WHERE EXISTS(SELECT 1 FROM suppliers WHERE org_id=$1 AND supplier_id=$2 AND status='active') "+
   "AND EXISTS(SELECT 1 FROM parts WHERE org_id=$1 AND part_id=$3 AND is_active=true) "+
   "ON CONFLICT(org_id,supplier_id,part_id) DO UPDATE SET supplier_sku=EXCLUDED.supplier_sku,unit_price=EXCLUDED.unit_price,currency=EXCLUDED.currency,available_quantity=EXCLUDED.available_quantity,lead_time_days=EXCLUDED.lead_time_days,updated_at=now() RETURNING supplier_id,part_id",
   [tenant.orgId,input.supplierId,input.partId,input.supplierSku?.trim()||null,input.unitPrice,currency,input.availableQuantity,input.leadTimeDays]
  );
  if(!result.rowCount)throw new Error("The supplier or part does not exist in this shop.");
  return {supplierId:input.supplierId,partId:input.partId,unitPrice:input.unitPrice,currency,availableQuantity:input.availableQuantity,leadTimeDays:input.leadTimeDays};
 });
}
export async function updateReorderSettings(tenant:TenantContext,input:{partId:string;reorderPoint:number;reorderQuantity:number}){
 if(!Number.isSafeInteger(input.reorderPoint)||input.reorderPoint<0||!Number.isSafeInteger(input.reorderQuantity)||input.reorderQuantity<0)throw new Error("Reorder values must be non-negative whole numbers.");
 return withTenantDatabase(tenant,async(client)=>{
  const result=await client.query("UPDATE parts SET reorder_point=$3,reorder_quantity=$4,updated_at=now() WHERE org_id=$1 AND part_id=$2 RETURNING part_id,sku,part_name,reorder_point,reorder_quantity",
   [tenant.orgId,input.partId,input.reorderPoint,input.reorderQuantity]);
  if(!result.rowCount)throw new Error("Part was not found in this shop.");
  return result.rows[0];
 });
}
export async function suggestReorders(tenant:TenantContext){
 const rows=await getStockLevels(tenant,{lowOnly:true});
 const recommendations=[];
 for(const row of rows){
  const reorderQuantity=calculateReorderQuantity({onHand:row.onHand,reserved:row.reserved,incoming:row.incoming,reorderPoint:row.reorderPoint,reorderQuantity:row.reorderQuantity});
  const offers=await withTenantDatabase(tenant,async(client)=>{
   const result=await client.query(
    "SELECT s.supplier_id,s.supplier_name,sp.unit_price,sp.currency,sp.available_quantity,sp.lead_time_days "+
    "FROM supplier_parts sp JOIN suppliers s ON s.org_id=sp.org_id AND s.supplier_id=sp.supplier_id "+
    "WHERE sp.org_id=$1 AND sp.part_id=$2 AND s.status='active'",
    [tenant.orgId,row.partId]
   );
   return rankSupplierOffers(result.rows.map(value=>supplierOffer(value as DbRow)));
  });
  recommendations.push({...row,recommendedQuantity:reorderQuantity,supplierOptions:offers});
 }
 return recommendations;
}
export async function createPurchaseOrderDraft(tenant:TenantContext,input:{supplierId:string;lines:Array<{partId:string;quantity:number}>;notes?:string}){
 if(!Array.isArray(input.lines)||input.lines.length<1||input.lines.length>50)throw new Error("A draft must contain between 1 and 50 lines.");
 const ids=new Set<string>();
 for(const line of input.lines){positiveInteger(line.quantity,"Order quantity");if(ids.has(line.partId))throw new Error("Each part may appear only once in a purchase order.");ids.add(line.partId);}
 const notes=input.notes?.trim()||null;
 if(notes&&notes.length>1000)throw new Error("Purchase-order notes cannot exceed 1,000 characters.");
 return withTenantDatabase(tenant,async(client)=>{
  const supplier=await client.query("SELECT supplier_name FROM suppliers WHERE org_id=$1 AND supplier_id=$2 AND status='active'",[tenant.orgId,input.supplierId]);
  if(!supplier.rowCount)throw new Error("The supplier is not active in this shop.");
  const lines:DbRow[]=[];
  let currency:string|null=null,total=0;
  for(const line of input.lines){
   const offer=await client.query(
    "SELECT sp.unit_price,sp.currency,p.sku,p.part_name FROM supplier_parts sp JOIN parts p ON p.org_id=sp.org_id AND p.part_id=sp.part_id "+
    "WHERE sp.org_id=$1 AND sp.supplier_id=$2 AND sp.part_id=$3",
    [tenant.orgId,input.supplierId,line.partId]
   );
   if(!offer.rowCount)throw new Error("The selected supplier has no manually recorded offer for part "+line.partId+".");
   const value=offer.rows[0];
   const nextCurrency=businessText(value.currency).trim();
   if(currency&&currency!==nextCurrency)throw new Error("A purchase order cannot mix currencies.");
   currency=nextCurrency;
   const unitPrice=number(value.unit_price);
   total+=unitPrice*line.quantity;
   lines.push({partId:line.partId,sku:value.sku,partName:value.part_name,quantity:line.quantity,unitPrice,currency:nextCurrency});
  }
  const poId=crypto.randomUUID();
  await client.query(
   "INSERT INTO purchase_orders(org_id,po_id,supplier_id,status,created_by,notes,currency,total) VALUES($1,$2,$3,'draft',$4,$5,$6,$7)",
   [tenant.orgId,poId,input.supplierId,tenant.userId,notes,currency??"USD",Number(total.toFixed(2))]
  );
  for(let i=0;i<lines.length;i++){
   const line=lines[i];
   await client.query("INSERT INTO purchase_order_lines(org_id,po_id,line_number,part_id,quantity_ordered,unit_price,currency) VALUES($1,$2,$3,$4,$5,$6,$7)",
    [tenant.orgId,poId,i+1,line.partId,line.quantity,line.unitPrice,line.currency]);
  }
  return {poId,supplierId:input.supplierId,supplierName:businessText(supplier.rows[0].supplier_name),status:"draft",currency:currency??"USD",total:Number(total.toFixed(2)),lines};
 });
}
export async function getPurchaseOrder(tenant:TenantContext,poId:string){
 return withTenantDatabase(tenant,async(client)=>{
  const header=await client.query(
   "SELECT po.po_id,po.status,po.supplier_id,s.supplier_name,po.created_by,po.approved_by,po.approved_at,po.notes,po.currency,po.total,po.created_at,po.updated_at "+
   "FROM purchase_orders po JOIN suppliers s ON s.org_id=po.org_id AND s.supplier_id=po.supplier_id WHERE po.org_id=$1 AND (po.po_id=$2 OR upper('PO-'||regexp_replace(po.po_id,'^.*[-_]',''))=upper($2))",
   [tenant.orgId,poId]
  );
  if(!header.rowCount)throw new Error("Purchase order not found in this shop.");
  const resolvedId=businessText(header.rows[0].po_id);
  const lines=await client.query(
   "SELECT l.line_number,l.part_id,p.sku,p.part_name,l.quantity_ordered,l.quantity_received,l.unit_price,l.currency "+
   "FROM purchase_order_lines l JOIN parts p ON p.org_id=l.org_id AND p.part_id=l.part_id WHERE l.org_id=$1 AND l.po_id=$2 ORDER BY l.line_number",
   [tenant.orgId,resolvedId]
  );
  return {...header.rows[0],po_number:poNumber(resolvedId),lines:lines.rows};
 });
}
export async function approvePurchaseOrder(tenant:TenantContext,poId:string){
 return withTenantDatabase(tenant,async(client)=>{
  const order=await client.query("SELECT po_id,status FROM purchase_orders WHERE org_id=$1 AND (po_id=$2 OR upper('PO-'||regexp_replace(po_id,'^.*[-_]',''))=upper($2)) FOR UPDATE",[tenant.orgId,poId]);
  if(!order.rowCount)throw new Error("Purchase order not found in this shop.");
  const resolvedId=businessText(order.rows[0].po_id);
  if(order.rows[0].status!=="draft")throw new Error("Only a draft purchase order can be approved.");
  const lines=await client.query("SELECT part_id,quantity_ordered FROM purchase_order_lines WHERE org_id=$1 AND po_id=$2 ORDER BY line_number",[tenant.orgId,resolvedId]);
  if(!lines.rowCount)throw new Error("This purchase order has no lines.");
  await client.query("UPDATE purchase_orders SET status='approved',approved_by=$3,approved_at=now(),updated_at=now() WHERE org_id=$1 AND po_id=$2",[tenant.orgId,resolvedId,tenant.userId]);
  await client.query("INSERT INTO purchase_order_approvals(org_id,approval_id,po_id,approved_by) VALUES($1,$2,$3,$4)",
   [tenant.orgId,crypto.randomUUID(),resolvedId,tenant.userId]);
  for(const line of lines.rows){
   await client.query("INSERT INTO stock_balances(org_id,part_id,on_hand,reserved,incoming) VALUES($1,$2,0,0,$3) "+
    "ON CONFLICT(org_id,part_id) DO UPDATE SET incoming=stock_balances.incoming+EXCLUDED.incoming,updated_at=now()",
    [tenant.orgId,line.part_id,line.quantity_ordered]);
  }
  return {poId:resolvedId,poNumber:poNumber(resolvedId),status:"approved",approvedBy:tenant.userId,incomingLines:lines.rowCount};
 });
}
export async function receivePurchaseOrder(tenant:TenantContext,input:{poId:string;lines:Array<{partId:string;quantity:number}>}){
 if(!input.lines.length||input.lines.length>50)throw new Error("Provide between 1 and 50 receipt lines.");
 return withTenantDatabase(tenant,async(client)=>{
  const order=await client.query("SELECT po_id,status FROM purchase_orders WHERE org_id=$1 AND (po_id=$2 OR upper('PO-'||regexp_replace(po_id,'^.*[-_]',''))=upper($2)) FOR UPDATE",[tenant.orgId,input.poId]);
  if(!order.rowCount)throw new Error("Purchase order not found in this shop.");
  const resolvedId=businessText(order.rows[0].po_id);
  if(!["approved","partially_received"].includes(businessText(order.rows[0].status)))throw new Error("Only an approved, not-yet-complete order can be received.");
  const lines=await client.query("SELECT part_id,quantity_ordered,quantity_received FROM purchase_order_lines WHERE org_id=$1 AND po_id=$2 FOR UPDATE",[tenant.orgId,resolvedId]);
  const lineByPart=new Map(lines.rows.map(row=>[businessText(row.part_id),row as DbRow]));
  const seen=new Set<string>();
  for(const receipt of input.lines){
   positiveInteger(receipt.quantity,"Received quantity");
   if(seen.has(receipt.partId))throw new Error("A part may appear only once in a receipt.");
   seen.add(receipt.partId);
   const line=lineByPart.get(receipt.partId);
   if(!line)throw new Error("The received part is not on this purchase order.");
   const remaining=number(line.quantity_ordered)-number(line.quantity_received);
   if(receipt.quantity>remaining)throw new Error("Received quantity exceeds the outstanding amount for part "+receipt.partId+".");
   const balance=await client.query("SELECT on_hand,incoming FROM stock_balances WHERE org_id=$1 AND part_id=$2 FOR UPDATE",[tenant.orgId,receipt.partId]);
   if(!balance.rowCount||number(balance.rows[0].incoming)<receipt.quantity)throw new Error("Incoming stock does not match the approved order. Refresh the order before receiving.");
   await client.query("UPDATE stock_balances SET on_hand=on_hand+$3,incoming=incoming-$3,updated_at=now() WHERE org_id=$1 AND part_id=$2",
    [tenant.orgId,receipt.partId,receipt.quantity]);
   await client.query("UPDATE purchase_order_lines SET quantity_received=quantity_received+$4 WHERE org_id=$1 AND po_id=$2 AND part_id=$3",
   [tenant.orgId,resolvedId,receipt.partId,receipt.quantity]);
   await client.query("INSERT INTO stock_movements(org_id,movement_id,part_id,movement_type,quantity_delta,reason,created_by,source_po_id) VALUES($1,$2,$3,'po_receipt',$4,$5,$6,$7)",
    [tenant.orgId,crypto.randomUUID(),receipt.partId,receipt.quantity,"Received against purchase order "+resolvedId,tenant.userId,resolvedId]);
  }
  const after=await client.query("SELECT bool_and(quantity_received=quantity_ordered) AS complete FROM purchase_order_lines WHERE org_id=$1 AND po_id=$2",[tenant.orgId,resolvedId]);
  const status=after.rows[0]?.complete===true?"received":"partially_received";
  await client.query("UPDATE purchase_orders SET status=$3,updated_at=now() WHERE org_id=$1 AND po_id=$2",[tenant.orgId,resolvedId,status]);
  return {poId:resolvedId,poNumber:poNumber(resolvedId),status,receivedLines:input.lines.length};
 });
}
export async function getInventorySummary(tenant:TenantContext){
 return withTenantDatabase(tenant,async(client)=>{
  const totals=await client.query(
   "SELECT count(*) FILTER (WHERE p.is_active)::int AS active_parts,COALESCE(sum(b.on_hand),0)::int AS on_hand,"+
   "count(*) FILTER (WHERE p.is_active AND COALESCE(b.on_hand,0)-COALESCE(b.reserved,0)+COALESCE(b.incoming,0)<p.reorder_point)::int AS low_stock,"+
   "COALESCE(sum(COALESCE(b.on_hand,0)*p.standard_cost),0)::numeric(14,2)::float8 AS inventory_value "+
   "FROM parts p LEFT JOIN stock_balances b ON b.org_id=p.org_id AND b.part_id=p.part_id WHERE p.org_id=$1",
   [tenant.orgId]
  );
  const orders=await client.query("SELECT count(*)::int AS open_purchase_orders,COALESCE(sum(total),0)::numeric(14,2)::float8 AS open_purchase_order_value FROM purchase_orders WHERE org_id=$1 AND status IN ('draft','approved','partially_received')",[tenant.orgId]);
  const settings=await client.query("SELECT currency FROM shop_settings WHERE org_id=$1",[tenant.orgId]);
  return {...totals.rows[0],...orders.rows[0],currency:businessText(settings.rows[0]?.currency).trim()||"USD"};
 });
}
export async function readCompanyReference(tenant:TenantContext,kind:"supplier-terms"|"catalog"){
 return withTenantDatabase(tenant,async(client)=>{
  await client.query("INSERT INTO shop_settings(org_id) VALUES($1) ON CONFLICT(org_id) DO NOTHING",[tenant.orgId]);
  if(kind==="supplier-terms"){
   const settings=await client.query("SELECT currency,supplier_terms,reorder_buffer_days,approval_threshold FROM shop_settings WHERE org_id=$1",[tenant.orgId]);
   const row=settings.rows[0] as DbRow;
   const suppliers=await client.query("SELECT supplier_name,status FROM suppliers WHERE org_id=$1 ORDER BY supplier_name LIMIT 100",[tenant.orgId]);
   return "# Shop supplier terms and purchasing playbook\n\n"+
    "- Currency: "+businessText(row.currency).trim()+"\n- Reorder buffer days: "+number(row.reorder_buffer_days)+
    "\n- Approval threshold: "+number(row.approval_threshold).toFixed(2)+" "+businessText(row.currency).trim()+
    "\n\n## Terms\n\n"+businessText(row.supplier_terms)+
    "\n\n## Supplier directory\n\n"+suppliers.rows.map(item=>"- "+businessText(item.supplier_name)+" ("+businessText(item.status)+")").join("\n");
  }
  const result=await client.query(
   "SELECT p.sku,p.part_name,p.manufacturer,p.unit,p.standard_cost,p.reorder_point,p.reorder_quantity,COALESCE(b.on_hand,0)::int AS on_hand "+
   "FROM parts p LEFT JOIN stock_balances b ON b.org_id=p.org_id AND b.part_id=p.part_id WHERE p.org_id=$1 AND p.is_active=true ORDER BY p.part_name LIMIT 500",
   [tenant.orgId]
  );
  return "# Shop parts catalogue\n\n"+result.rows.map(item=>{
   const row=item as DbRow;
   return "- "+businessText(row.sku)+" — "+businessText(row.part_name)+(row.manufacturer?" / "+businessText(row.manufacturer):"")+
    "; on hand "+number(row.on_hand)+" "+businessText(row.unit)+"; standard cost "+number(row.standard_cost).toFixed(2)+
    "; reorder at "+number(row.reorder_point)+", usual order "+number(row.reorder_quantity);
  }).join("\n");
 });
}

export async function createPart(tenant:TenantContext,input:{
 sku:string;partName:string;manufacturer?:string;description?:string;unit?:string;
 standardCost:number;reorderPoint:number;reorderQuantity:number;
}){
 const sku=requiredText(input.sku,"SKU",100);
 const partName=requiredText(input.partName,"Part name",180);
 const unit=requiredText(input.unit??"each","Unit",24);
 if(!Number.isFinite(input.standardCost)||input.standardCost<0)throw new Error("Standard cost must be zero or greater.");
 if(!Number.isSafeInteger(input.reorderPoint)||input.reorderPoint<0||!Number.isSafeInteger(input.reorderQuantity)||input.reorderQuantity<0)
  throw new Error("Reorder values must be non-negative whole numbers.");
 const partId=crypto.randomUUID();
 return withTenantDatabase(tenant,async(client)=>{
  const result=await client.query(
   "INSERT INTO parts(org_id,part_id,sku,part_name,manufacturer,description,unit,standard_cost,reorder_point,reorder_quantity) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING part_id,sku,part_name,manufacturer,unit,standard_cost,reorder_point,reorder_quantity",
   [tenant.orgId,partId,sku,partName,input.manufacturer?.trim()||null,input.description?.trim()||null,unit,input.standardCost,input.reorderPoint,input.reorderQuantity]
  );
  await client.query("INSERT INTO stock_balances(org_id,part_id,on_hand,reserved,incoming) VALUES($1,$2,0,0,0)",[tenant.orgId,partId]);
  return {...partRow(result.rows[0] as DbRow),onHand:0,reserved:0,incoming:0,available:0,projected:0,lowStock:input.reorderPoint>0};
 });
}
export async function updateShopPurchasingTerms(tenant:TenantContext,input:{
 currency:string;supplierTerms:string;reorderBufferDays:number;approvalThreshold:number;
}){
 const currency=input.currency.trim().toUpperCase();
 const terms=requiredText(input.supplierTerms,"Supplier terms",2000);
 if(!/^[A-Z]{3}$/.test(currency))throw new Error("Currency must be a three-letter ISO code.");
 if(!Number.isSafeInteger(input.reorderBufferDays)||input.reorderBufferDays<0||input.reorderBufferDays>90)throw new Error("Reorder buffer must be between 0 and 90 days.");
 if(!Number.isFinite(input.approvalThreshold)||input.approvalThreshold<0)throw new Error("Approval threshold must be zero or greater.");
 return withTenantDatabase(tenant,async(client)=>{
  const result=await client.query(
   "INSERT INTO shop_settings(org_id,currency,supplier_terms,reorder_buffer_days,approval_threshold) VALUES($1,$2,$3,$4,$5) "+
   "ON CONFLICT(org_id) DO UPDATE SET currency=EXCLUDED.currency,supplier_terms=EXCLUDED.supplier_terms,reorder_buffer_days=EXCLUDED.reorder_buffer_days,approval_threshold=EXCLUDED.approval_threshold,updated_at=now() "+
   "RETURNING currency,supplier_terms,reorder_buffer_days,approval_threshold",
   [tenant.orgId,currency,terms,input.reorderBufferDays,input.approvalThreshold]
  );
  const row=result.rows[0] as DbRow;
  return {currency:businessText(row.currency).trim(),supplier_terms:businessText(row.supplier_terms),reorder_buffer_days:number(row.reorder_buffer_days),approval_threshold:number(row.approval_threshold)};
 });
}
export async function listPurchaseOrders(tenant:TenantContext,input:{status?:string;limit?:number}={}){
 return withTenantDatabase(tenant,async(client)=>{
  const result=await client.query(
   "SELECT po.po_id,'PO-'||upper(regexp_replace(po.po_id,'^.*[-_]','')) AS po_number,po.status,po.currency,po.total,po.created_at,po.approved_at,s.supplier_name,(SELECT count(*)::int FROM purchase_order_lines l WHERE l.org_id=po.org_id AND l.po_id=po.po_id) AS line_count "+
   "FROM purchase_orders po JOIN suppliers s ON s.org_id=po.org_id AND s.supplier_id=po.supplier_id "+
   "WHERE po.org_id=$1 AND ($2::text IS NULL OR po.status=$2) ORDER BY po.created_at DESC LIMIT $3",
   [tenant.orgId,input.status??null,Math.max(1,Math.min(100,input.limit??30))]
  );
  return result.rows;
 });
}
