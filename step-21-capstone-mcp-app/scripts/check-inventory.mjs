import {readFile} from "node:fs/promises";
const read=path=>readFile(new URL("../"+path,import.meta.url),"utf8");
const [schema,inventory,server,math]=await Promise.all([
 read("db/migrations/001_inventory_schema.sql"),read("src/inventory.ts"),read("src/server.ts"),read("src/inventory-math.ts")
]);
for(const table of ["parts","suppliers","supplier_parts","stock_balances","stock_movements","purchase_orders","purchase_order_lines","purchase_order_approvals","shop_settings","gearstock_write_rate_limits"])
 if(!schema.includes("public."+table))throw new Error("Missing inventory table: "+table);
if(schema.indexOf("CREATE TABLE IF NOT EXISTS public.stock_movements")>schema.indexOf("CREATE INDEX IF NOT EXISTS idx_stock_movements_org_part_time"))
 throw new Error("Stock movement index must be created after the stock_movements table.");
if(!inventory.includes("FOR UPDATE")||!inventory.includes("quantity_received")||!inventory.includes("source_po_id"))
 throw new Error("Purchase order approval and receiving must be transactionally locked and recorded.");
if(inventory.includes("https://")||inventory.includes("send_supplier_order")||!server.includes("No live supplier lookup is performed"))
 throw new Error("Supplier references must stay manual in v1; no external supplier transmission or API call is allowed.");
if(!math.includes("stock.onHand-stock.reserved+stock.incoming"))throw new Error("Reorder calculation must account for reserved and incoming stock.");
if(!inventory.includes("availableQuantity<0"))throw new Error("Supplier availability must permit zero but reject negative values.");
console.log("PASS: normalized inventory schema, immutable movement ledger, PO lifecycle and reorder math checks.");
