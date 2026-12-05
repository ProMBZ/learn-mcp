import React,{useEffect,useMemo,useState} from "react";
import {createRoot} from "react-dom/client";
import {App} from "@modelcontextprotocol/ext-apps";
import "./styles.css";
type View="overview"|"revenue_trend"|"product_performance"|"order_activity";
type Row={label:string;value:number;secondaryValue:number|null};
type Payload={view:View;kpis:{revenue:number;orders:number;units:number;averageOrderValue:number};rows:Row[];range:{startDate:string;endDateExclusive:string}};
function money(value:number){return new Intl.NumberFormat(undefined,{style:"currency",currency:"USD",maximumFractionDigits:0}).format(value);}
function Dashboard(){
 const [view,setView]=useState<View>("overview");const [payload,setPayload]=useState<Payload|null>(null);
 const [message,setMessage]=useState("Waiting for a sales question…");const [busy,setBusy]=useState(false);
 const [app]=useState(()=>new App({name:"GearStock Sales Dashboard",version:"1.0.0"}));
 useEffect(()=>{
  app.ontoolresult=result=>{const next=result.structuredContent as Payload|undefined;
   if(next?.kpis){setPayload(next);setMessage("");}else setMessage(result.content?.find(item=>item.type==="text")?.text??"No dashboard data returned.");
   setBusy(false);
  };
  app.connect().then(()=>void load("overview")).catch(error=>setMessage(error instanceof Error?error.message:"Could not connect to host."));
 },[app]);
 async function load(next:View){setView(next);setBusy(true);setMessage("Loading dashboard…");
  try{await app.callServerTool({name:"get_sales_dashboard",arguments:{view:next}});}
  catch(error){setBusy(false);setMessage(error instanceof Error?error.message:"Could not load dashboard.");}
 }
 const max=useMemo(()=>Math.max(1,...(payload?.rows??[]).map(row=>row.value)),[payload]);
 return <main><div className="toolbar"><div><h1>Sales dashboard</h1><p>Ask a business question; GearStock presents the matching view.</p></div>
 <select aria-label="Dashboard view" value={view} onChange={event=>void load(event.target.value as View)}>
  <option value="overview">Overview</option><option value="revenue_trend">Revenue trend</option><option value="product_performance">Top products</option><option value="order_activity">Order activity</option>
 </select></div>
 {payload?<><section className="summary">
  <article><span>Revenue</span><strong>{money(payload.kpis.revenue)}</strong></article><article><span>Orders</span><strong>{payload.kpis.orders.toLocaleString()}</strong></article>
  <article><span>Units sold</span><strong>{payload.kpis.units.toLocaleString()}</strong></article><article><span>Average order</span><strong>{money(payload.kpis.averageOrderValue)}</strong></article>
 </section>
 {view!=="overview"?<section><h2>{view==="revenue_trend"?"Revenue by month":view==="product_performance"?"Product performance":"Orders by status"}</h2>
  {payload.rows.length?<div className="bars" role="list">{payload.rows.map(row=><div className="bar-item" role="listitem" key={row.label}>
   <strong>{view==="order_activity"?row.value.toLocaleString():money(row.value)}</strong><div className="bar" style={{height:Math.max(5,130*row.value/max)+"px"}}/>
   <span className="bar-label">{row.label}</span>{row.secondaryValue!==null?<small>{row.secondaryValue.toLocaleString()} {view==="product_performance"||view==="revenue_trend"?"units":"items"}</small>:null}
  </div>)}</div>:<p>No data in this date range.</p>}
 </section>:<p>Choose a dashboard view or ask GearStock a more specific sales question.</p>}
 <p className="muted">Date range: {payload.range.startDate} to {payload.range.endDateExclusive} (end date exclusive)</p>
 </>:<p>{message}</p>}
 <button disabled={busy} onClick={()=>void load(view)}>{busy?"Refreshing…":"Refresh"}</button>
 </main>;
}
createRoot(document.getElementById("root")!).render(<Dashboard/>);
