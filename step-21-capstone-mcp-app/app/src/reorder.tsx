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

function Reorder(){
 const {call,busy,message,ready}=useGearStock("GearStock Reorder Review");
 const [rows,setRows]=useState<any[]>([]);const [supplier,setSupplier]=useState<Record<string,string>>({});
 const [quantities,setQuantities]=useState<Record<string,string>>({});
 async function refresh(){await call("suggest_reorders",{},data=>setRows(Array.isArray(data.suggestions)?data.suggestions:[]));}
 async function draft(row:any){
  const supplierId=supplier[row.partId]??row.supplierOptions?.[0]?.supplierId;
  if(!supplierId)return;
  const quantity=Number(quantities[row.partId]||row.recommendedQuantity);
  if(!Number.isSafeInteger(quantity)||quantity<1)return;
  await call("create_purchase_order_draft",{supplierId,lines:[{partId:row.partId,quantity}],notes:"Prepared from GearStock reorder review."});
 }
 useEffect(()=>{if(ready)void refresh();},[ready]);
 return <main><div className="toolbar"><div><h1>Reorder review</h1><p>Supplier offers are manually maintained references, not live quotes.</p></div><button disabled={busy||!ready} onClick={()=>void refresh()}>Refresh</button></div>
 {rows.length===0?<p>No low-stock rows returned. Refresh after stock is entered.</p>:rows.map(row=><section className="task-card" key={row.partId}>
  <h2>{row.sku} · {row.partName}</h2><p>On hand {row.onHand}, reserved {row.reserved}, incoming {row.incoming}; projected {row.projected}. Reorder point {row.reorderPoint}.</p>
  <strong>Suggested quantity: {row.recommendedQuantity}</strong>
  {row.supplierOptions?.length?<><label>Supplier offer<select value={supplier[row.partId]??row.supplierOptions[0].supplierId} onChange={e=>setSupplier(old=>({...old,[row.partId]:e.target.value}))}>
   {row.supplierOptions.map((offer:any)=><option value={offer.supplierId} key={offer.supplierId}>{offer.supplierName}: {offer.currency} {offer.unitPrice.toFixed(2)} · {offer.availableQuantity} available · {offer.leadTimeDays} days</option>)}</select></label>
   <label>Order quantity<input type="number" min="1" value={quantities[row.partId]??String(row.recommendedQuantity)} onChange={e=>setQuantities(old=>({...old,[row.partId]:e.target.value}))}/></label>
   <button disabled={busy||!ready} onClick={()=>void draft(row)}>Prepare draft PO</button>
  </>:<p>No supplier offers recorded. Add a supplier offer before preparing a purchase order.</p>}
 </section>)}
 <p>{message}</p></main>;
}
createRoot(document.getElementById("root")!).render(<Reorder/>);
