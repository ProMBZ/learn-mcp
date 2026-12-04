import React,{useEffect,useState} from "react";
import {createRoot} from "react-dom/client";
import {App} from "@modelcontextprotocol/ext-apps";
import "./styles.css";
type Order={orderId:string;orderDate:string;status:string;customerName:string;total:number};
type Payload={orders?:Order[];nextCursor?:string|null};
function OrdersWidget(){
 const [orders,setOrders]=useState<Order[]>([]);const [cursor,setCursor]=useState<string|null>(null);
 const [message,setMessage]=useState("Waiting for the order list…");const [busy,setBusy]=useState(false);
 const [app]=useState(()=>new App({name:"GearStock Orders Table",version:"1.0.0"}));
 useEffect(()=>{
  app.ontoolresult=(result)=>{const payload=result.structuredContent as Payload|undefined;
   if(payload?.orders){setOrders(payload.orders);setCursor(payload.nextCursor??null);setMessage(payload.orders.length?"":"No orders found.");}
   else setMessage(result.content?.find(item=>item.type==="text")?.text??"No order data returned.");
   setBusy(false);};
  app.connect().catch((error:unknown)=>setMessage(error instanceof Error?error.message:"Could not connect to host."));
 },[app]);
 async function refresh(nextCursor?:string){setBusy(true);setMessage("Loading orders…");
  try{await app.callServerTool({name:"list_orders",arguments:{limit:20,...(nextCursor?{cursor:nextCursor}:{})}});}
  catch(error){setBusy(false);setMessage(error instanceof Error?error.message:"Could not load orders.");}}
 return <main><div className="toolbar"><div><h1>Recent orders</h1><p>Orders for the company selected in your GearStock connection.</p></div><button disabled={busy} onClick={()=>void refresh()}>{busy?"Loading…":"Refresh"}</button></div>
  {message&&!orders.length?<p>{message}</p>:null}
  {orders.length>0?<div className="table-wrap"><table><thead><tr><th>Order</th><th>Date</th><th>Customer</th><th>Status</th><th>Total</th></tr></thead><tbody>{orders.map(order=><tr key={order.orderId}><td>{order.orderId.slice(0,8)}</td><td>{order.orderDate}</td><td>{order.customerName}</td><td><span className="status">{order.status}</span></td><td>{order.total.toFixed(2)}</td></tr>)}</tbody></table></div>:null}
  {cursor?<button disabled={busy} onClick={()=>void refresh(cursor)}>Load next page</button>:null}</main>;
}
createRoot(document.getElementById("root")!).render(<OrdersWidget/>);