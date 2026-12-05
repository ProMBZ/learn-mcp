import React,{useEffect,useState} from "react";
import {createRoot} from "react-dom/client";
import {App} from "@modelcontextprotocol/ext-apps";
import "./styles.css";
function useGearStock(name:string){
 const [app]=useState(()=>new App({name,version:"1.0.0"}));
 const [ready,setReady]=useState(false);
 const [message,setMessage]=useState("Connecting to GearStock…");
 const [busy,setBusy]=useState(false);
 useEffect(()=>{
  let live=true;
  app.connect().then(()=>{if(live){setReady(true);setMessage("Connected.");}})
   .catch(error=>{if(live)setMessage(error instanceof Error?error.message:"Could not connect to GearStock.");});
  return()=>{live=false;};
 },[app]);
 async function call(tool:string,args:Record<string,unknown>={},onResult?:(data:Record<string,unknown>)=>void){
  if(!ready){setMessage("The GearStock connection is not ready yet.");return;}
  setBusy(true);setMessage("Working…");
  app.ontoolresult=result=>{
   const data=result.structuredContent as Record<string,unknown>|undefined;
   if(data)onResult?.(data);
   const text=result.content?.find(item=>item.type==="text");
   setMessage(text?.text??(result.isError?"The tool reported an error.":"Done."));
   setBusy(false);
  };
  try{await app.callServerTool({name:tool,arguments:args});}
  catch(error){setBusy(false);setMessage(error instanceof Error?error.message:"Tool call failed.");}
 }
 return {call,busy,message,ready};
}

function PurchaseOrders(){
 const {call,busy,message,ready}=useGearStock("GearStock Purchase Orders");
 const [orders,setOrders]=useState<any[]>([]);const [poId,setPoId]=useState("");const [detail,setDetail]=useState<any|null>(null);
 async function refresh(){await call("list_purchase_orders",{limit:50},data=>setOrders(Array.isArray(data.purchaseOrders)?data.purchaseOrders:[]));}
 async function open(id:string){setPoId(id);await call("get_purchase_order",{poId:id},data=>setDetail(data.purchaseOrder??null));}
 async function approve(){if(!poId)return;await call("approve_purchase_order",{poId});}
 useEffect(()=>{if(ready)void refresh();},[ready]);
 return <main><div className="toolbar"><div><h1>Purchase orders</h1><p>Internal drafts and approvals only. GearStock does not send orders to suppliers.</p></div><button disabled={busy||!ready} onClick={()=>void refresh()}>Refresh</button></div>
 <div className="table-wrap"><table><thead><tr><th>PO</th><th>Supplier</th><th>Status</th><th>Total</th><th>Created</th></tr></thead><tbody>
 {orders.map(order=><tr key={order.po_id}><td><button className="link" onClick={()=>void open(order.po_id)}>{String(order.po_id).slice(0,8)}</button></td><td>{order.supplier_name}</td><td>{order.status}</td><td>{order.currency} {Number(order.total).toFixed(2)}</td><td>{String(order.created_at).slice(0,10)}</td></tr>)}
 </tbody></table></div>
 {detail?<section className="task-card"><h2>Purchase order {String(detail.po_id).slice(0,8)}</h2><p>Status: {detail.status} · {detail.supplier_name} · {detail.currency} {Number(detail.total).toFixed(2)}</p>
  {(detail.lines??[]).map((line:any)=><p key={line.line_number}>{line.sku} {line.part_name}: {line.quantity_received}/{line.quantity_ordered} received</p>)}
  {detail.status==="draft"?<button disabled={busy||!ready} onClick={()=>void approve()}>Approve purchase order</button>:null}
 </section>:null}<p>{message}</p></main>;
}
createRoot(document.getElementById("root")!).render(<PurchaseOrders/>);
