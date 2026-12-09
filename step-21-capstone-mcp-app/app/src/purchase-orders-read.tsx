import React,{useEffect,useState} from "react";
import {createRoot} from "react-dom/client";
import {App} from "@modelcontextprotocol/ext-apps";
import "./styles.css";

type Row=Record<string,unknown>;
function text(row:Row,key:string):string{return String(row[key]??"");}
function money(row:Row):string{return `${text(row,"currency")} ${Number(row.total??0).toFixed(2)}`;}

function PurchaseOrdersRead(){
 const [app]=useState(()=>new App({name:"GearStock Purchase Orders",version:"1.0.0"}));
 const [ready,setReady]=useState(false);const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState("Connecting to GearStock…");const [orders,setOrders]=useState<Row[]>([]);const [detail,setDetail]=useState<Row|null>(null);
 async function call(tool:string,args:Row,onData:(data:Row)=>void){
  setBusy(true);setMessage("Loading…");
  app.ontoolresult=result=>{const data=result.structuredContent as Row|undefined;if(data)onData(data);const item=result.content?.find(value=>value.type==="text");setMessage(item?.text??(result.isError?"The tool reported an error.":"Loaded."));setBusy(false);};
  try{await app.callServerTool({name:tool,arguments:args});}catch(error){setMessage(error instanceof Error?error.message:"Tool call failed.");setBusy(false);}
 }
 async function refresh(){await call("list_purchase_orders",{limit:50},data=>setOrders(Array.isArray(data.purchaseOrders)?data.purchaseOrders as Row[]:[]));}
 async function open(poId:string){await call("get_purchase_order",{poId},data=>setDetail((data.purchaseOrder??null) as Row|null));}
 useEffect(()=>{app.connect().then(()=>{setReady(true);setMessage("Connected.");}).catch(error=>setMessage(error instanceof Error?error.message:"Could not connect."));},[app]);
 useEffect(()=>{if(ready)void refresh();},[ready]);
 return <main>
  <div className="toolbar"><div><span className="eyebrow">GEARSTOCK · READ ONLY</span><h1>Purchase orders</h1><p>Review internal drafts and approvals. Nothing is sent to a supplier from this view.</p></div><button disabled={!ready||busy} onClick={()=>void refresh()}>Refresh</button></div>
  {orders.length===0?<div className="empty-state"><h2>No purchase orders found</h2><p>This shop has no orders matching the selected view.</p></div>:<div className="table-wrap"><table><thead><tr><th>PO number</th><th>Supplier</th><th>Status</th><th>Total</th><th>Created</th></tr></thead><tbody>{orders.map(order=><tr key={text(order,"po_id")}><td><button className="link" onClick={()=>void open(text(order,"po_id"))}>{text(order,"po_number")||text(order,"po_id")}</button></td><td>{text(order,"supplier_name")}</td><td><span className="status">{text(order,"status")}</span></td><td>{money(order)}</td><td>{text(order,"created_at").slice(0,10)}</td></tr>)}</tbody></table></div>}
  {detail?<section className="task-card"><span className="eyebrow">PURCHASE ORDER DETAIL</span><h2>{text(detail,"po_number")||text(detail,"po_id")}</h2><p>{text(detail,"supplier_name")} · <span className="status">{text(detail,"status")}</span> · {money(detail)}</p><div className="table-wrap"><table><thead><tr><th>SKU</th><th>Part</th><th>Ordered</th><th>Received</th><th>Unit price</th></tr></thead><tbody>{(Array.isArray(detail.lines)?detail.lines as Row[]:[]).map(line=><tr key={text(line,"line_number")}><td>{text(line,"sku")}</td><td>{text(line,"part_name")}</td><td>{text(line,"quantity_ordered")}</td><td>{text(line,"quantity_received")}</td><td>{text(line,"currency")} {Number(line.unit_price??0).toFixed(2)}</td></tr>)}</tbody></table></div></section>:null}
  <p className="message">{message}</p>
 </main>;
}
createRoot(document.getElementById("root")!).render(<PurchaseOrdersRead/>);
