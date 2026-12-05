import {readFile} from "node:fs/promises";
const read=path=>readFile(new URL("../"+path,import.meta.url),"utf8");
export function hasCallerControlledTenantSelector(source){
 return /inputSchema\s*:\s*z\.object\s*\(\s*\{[^}]{0,1200}\b(?:orgId|companyId|tenantId)\s*:/s.test(source);
}
export function hasConfirmationGap(source,toolName){
 return !source.includes(toolName+":{");
}
const [server,security,utils,db,schema]=await Promise.all([
 read("src/server.ts"),read("src/security.ts"),read("src/security-utils.ts"),read("src/db.ts"),read("db/migrations/001_inventory_schema.sql")
]);
if(hasCallerControlledTenantSelector(server))throw new Error("Tool input must never let a caller select a tenant.");
if(!db.includes("set_config('app.tenant_id'")||!db.includes("BEGIN"))throw new Error("Tenant DB queries must set app.tenant_id in a transaction.");
if(!schema.includes("ENABLE ROW LEVEL SECURITY")||!schema.includes("FORCE ROW LEVEL SECURITY"))throw new Error("Every inventory business table must use forced RLS.");
for(const tool of ["record_stock_movement","create_purchase_order_draft","approve_purchase_order","receive_purchase_order","create_part","add_supplier","update_supplier_offer","update_reorder_settings","update_shop_purchasing_terms"])
 if(hasConfirmationGap(utils,tool))throw new Error("Protected write is missing a confirmation policy: "+tool);
if(!security.includes("requireToolConfirmation")||!security.includes("consumeWriteRateLimit"))throw new Error("Protected writes must require confirmation and a server-side rate limit.");
if(!server.includes("Never transmit supplier")||server.includes("send_supplier_order"))throw new Error("The v1 server must not add external supplier transmission.");
console.log("PASS: tenant selection, RLS, confirmation and supplier-transmission architecture guards.");
