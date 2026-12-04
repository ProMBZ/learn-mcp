import React,{useEffect,useMemo,useState} from "react";
import {createRoot} from "react-dom/client";
import {App} from "@modelcontextprotocol/ext-apps";
import "./styles.css";
type Row={period?:string;label?:string;revenue?:number;units?:number;orders?:number};
type Payload={rows?:Row[]};
function SalesChart(){
 const [groupBy,setGroupBy]=useState<"month"|"product"|"customer">("month");const [rows,setRows]=useState<Row[]>([]);
 const [message,setMessage]=useState("Loading sales…");const [busy,setBusy]=useState(false);
 const [app]=useState(()=>new App({name:"GearStock Sales Chart",version:"1.0.0"}));
 useEffect(()=>{
  app.ontoolresult=(result)=>{const payload=result.structuredContent as Payload|undefined;
   if(payload?.rows){setRows(payload.rows);setMessage(payload.rows.length?"":"No sales data found.");}
   else setMessage(result.content?.find(item=>item.type==="text")?.text??"No sales data returned.");
   setBusy(false);};
  app.connect().then(()=>void load("month")).catch((error:unknown)=>setMessage(error instanceof Error?error.message:"Could not connect to host."));
 },[app]);
 async function load(type:"month"|"product"|"customer"){setBusy(true);setMessage("Loading summary…");
  try{await app.callServerTool({name:"get_sales_summary",arguments:{groupBy:type,limit:12}});}
  catch(error){setBusy(false);setMessage(error instanceof Error?error.message:"Could not load summary.");}}
 const max=useMemo(()=>Math.max(1,...rows.map(row=>Number(row.revenue??row.units??row.orders??0))),[rows]);
 const total=useMemo(()=>rows.reduce((sum,row)=>sum+Number(row.revenue??0),0),[rows]);
 return <main><h1>Sales overview</h1><p>Company sales, grouped by the measure you choose.</p>
  <div className="toolbar"><select value={groupBy} onChange={event=>{const value=event.target.value as typeof groupBy;setGroupBy(value);void load(value);}}><option value="month">Revenue by month</option><option value="product">Revenue by product</option><option value="customer">Revenue by customer</option></select><button disabled={busy} onClick={()=>void load(groupBy)}>Refresh</button></div>
  <div className="summary"><span>{rows.length} groups</span><span>Total shown: {total.toFixed(2)}</span></div>
  {rows.length?<div className="bars" role="img" aria-label="Sales comparison bar chart">{rows.map((row,index)=>{const value=Number(row.revenue??row.units??row.orders??0);const label=row.period??row.label??("Item "+(index+1));return <div className="bar-item" key={label}><strong>{Number(row.revenue??0).toFixed(0)}</strong><div className="bar" style={{height:Math.max(4,150*value/max)+"px"}}/><span className="bar-label">{label}</span></div>;})}</div>:<p>{message}</p>}</main>;
}
createRoot(document.getElementById("root")!).render(<SalesChart/>);