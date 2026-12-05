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

function Dashboard(){
 const {call,busy,message,ready}=useGearStock("GearStock Inventory Dashboard");
 const [summary,setSummary]=useState<any|null>(null);
 async function refresh(){await call("get_inventory_summary",{},data=>setSummary(data.summary??null));}
 useEffect(()=>{if(ready)void refresh();},[ready]);
 const fmt=(value:any,currency:string)=>new Intl.NumberFormat(undefined,{style:"currency",currency}).format(Number(value??0));
 return <main><div className="toolbar"><div><h1>Inventory overview</h1><p>Stock, valuation and purchasing activity for the selected shop.</p></div><button disabled={busy||!ready} onClick={()=>void refresh()}>Refresh</button></div>
 {summary?<section className="summary">
  <article><span>Active parts</span><strong>{Number(summary.active_parts??0).toLocaleString()}</strong></article>
  <article><span>Units on hand</span><strong>{Number(summary.on_hand??0).toLocaleString()}</strong></article>
  <article><span>Low-stock parts</span><strong>{Number(summary.low_stock??0).toLocaleString()}</strong></article>
  <article><span>Inventory value</span><strong>{fmt(summary.inventory_value,summary.currency??"USD")}</strong></article>
  <article><span>Open purchase orders</span><strong>{Number(summary.open_purchase_orders??0).toLocaleString()}</strong></article>
  <article><span>Open PO value</span><strong>{fmt(summary.open_purchase_order_value,summary.currency??"USD")}</strong></article>
 </section>:<p>{message}</p>}<p>{message}</p></main>;
}
createRoot(document.getElementById("root")!).render(<Dashboard/>);
