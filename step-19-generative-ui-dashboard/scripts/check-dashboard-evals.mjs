import {readFile} from "node:fs/promises";
const cases=JSON.parse(await readFile(new URL("../evals/dashboard-cases.json",import.meta.url),"utf8"));
if(!Array.isArray(cases)||cases.length!==20)throw new Error("Expected exactly 20 dashboard evaluation cases.");
const ids=new Set(),views=new Set(["overview","revenue_trend","product_performance","order_activity"]);
for(const item of cases){
 if(!item||typeof item.id!=="string"||ids.has(item.id))throw new Error("Each dashboard eval needs a unique id.");
 ids.add(item.id);
 if(typeof item.prompt!=="string"||item.prompt.trim().length<8)throw new Error("Every dashboard eval needs a realistic prompt.");
 if(item.expectedTool!=="get_sales_dashboard"||item.expectedWidget!=="ui://gearstock/sales-dashboard.html"||!views.has(item.expectedView))throw new Error("Invalid dashboard eval contract: "+item.id);
}
console.log("PASS: 20 dashboard prompt-to-widget evaluation cases are valid.");
