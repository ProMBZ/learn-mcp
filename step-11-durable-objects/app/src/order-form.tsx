import React,{useEffect,useState} from "react";
import {createRoot} from "react-dom/client";
import {App} from "@modelcontextprotocol/ext-apps";
import "./styles.css";
type Created={orderId?:string;itemCount?:number};
function OrderForm(){
 const [customerId,setCustomerId]=useState("");const [productId,setProductId]=useState("");const [quantity,setQuantity]=useState(1);
 const [busy,setBusy]=useState(false);const [message,setMessage]=useState("Enter customer and product IDs from your company's catalogue.");
 const [app]=useState(()=>new App({name:"GearStock Order Entry",version:"1.0.0"}));
 useEffect(()=>{
  app.ontoolresult=(result)=>{const data=result.structuredContent as Created|undefined;
   setMessage(data?.orderId?"Order "+data.orderId+" created with "+data.itemCount+" line(s).":result.content?.find(item=>item.type==="text")?.text??"No result returned.");
   setBusy(false);};
  app.connect().catch((error:unknown)=>setMessage(error instanceof Error?error.message:"Could not connect to host."));
 },[app]);
 async function submit(event:React.FormEvent<HTMLFormElement>){event.preventDefault();
  if(!customerId.trim()||!productId.trim()||!Number.isInteger(quantity)||quantity<1){setMessage("Enter valid customer, product and quantity values.");return;}
  setBusy(true);setMessage("Submitting order…");
  try{await app.callServerTool({name:"create_order",arguments:{customerId:customerId.trim(),items:[{productId:productId.trim(),quantity}]}});}
  catch(error){setBusy(false);setMessage(error instanceof Error?error.message:"Could not create order.");}}
 return <main className="form-card"><h1>New sales order</h1><p>The server verifies the customer and product belong to your selected company and snapshots the catalogue price.</p>
  <form className="form-grid" onSubmit={submit}>
   <label className="field full">Customer ID<input required maxLength={80} value={customerId} onChange={event=>setCustomerId(event.target.value)}/></label>
   <label className="field">Product ID<input required maxLength={80} value={productId} onChange={event=>setProductId(event.target.value)}/></label>
   <label className="field">Quantity<input required type="number" min={1} max={999} value={quantity} onChange={event=>setQuantity(Number(event.target.value))}/></label>
   <div className="field full"><button type="submit" disabled={busy}>{busy?"Submitting…":"Create order"}</button></div>
  </form><p aria-live="polite">{message}</p><p>Check all details before submitting. This action writes to the company sales database.</p></main>;
}
createRoot(document.getElementById("root")!).render(<OrderForm/>);
