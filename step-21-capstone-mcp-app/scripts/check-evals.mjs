import {readFile} from "node:fs/promises";
const cases=JSON.parse(await readFile(new URL("../evals/inventory-cases.json",import.meta.url),"utf8"));
const tools=new Set(["search_parts","get_stock_levels","record_stock_movement","list_suppliers","suggest_reorders","create_purchase_order_draft","list_purchase_orders","get_purchase_order","approve_purchase_order","receive_purchase_order","get_inventory_summary","create_part","add_supplier","update_supplier_offer","update_reorder_settings"]);
const widgets=new Set(["ui://gearstock/parts.html","ui://gearstock/reorder.html","ui://gearstock/purchase-order.html","ui://gearstock/inventory-dashboard.html"]);
if(!Array.isArray(cases)||cases.length!==25)throw new Error("Expected exactly 25 realistic inventory evaluation cases.");
const ids=new Set();
for(const item of cases){
 if(!item||typeof item.id!=="string"||ids.has(item.id))throw new Error("Evaluation case IDs must be unique.");
 ids.add(item.id);
 if(typeof item.prompt!=="string"||item.prompt.trim().length<12)throw new Error("Every evaluation needs a realistic user prompt.");
 if(!tools.has(item.expectedTool))throw new Error("Unknown expected tool: "+item.expectedTool);
 if(item.expectedWidget!==null&&!widgets.has(item.expectedWidget))throw new Error("Unknown expected widget: "+item.expectedWidget);
}
for(const tool of ["search_parts","get_stock_levels","suggest_reorders","create_purchase_order_draft","get_inventory_summary"])
 if(!cases.some(item=>item.expectedTool===tool))throw new Error("Missing coverage for "+tool);
console.log("PASS: 25 inventory prompts cover core tools and intent-selected screens.");
