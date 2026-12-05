import React,{useEffect,useState} from "react";
import {createRoot} from "react-dom/client";
import {App} from "@modelcontextprotocol/ext-apps";
import "./styles.css";
type Plan={planKey:"free"|"pro"|"team";status:string;monthlyLimit:number;used:number;remaining:number;currentPeriodEnd:string|null;upgradeAvailable:boolean};
function Billing(){
 const [plan,setPlan]=useState<Plan|null>(null);const [selected,setSelected]=useState<"pro"|"team">("pro");
 const [checkoutUrl,setCheckoutUrl]=useState("");const [message,setMessage]=useState("Loading company usage…");const [busy,setBusy]=useState(false);
 const [app]=useState(()=>new App({name:"GearStock Billing",version:"1.0.0"}));
 useEffect(()=>{
  app.ontoolresult=result=>{
   const payload=result.structuredContent as Partial<Plan>&{checkoutUrl?:string}|undefined;
   if(payload?.planKey&&typeof payload.used==="number"){setPlan(payload as Plan);setMessage("");}
   else if(typeof payload?.checkoutUrl==="string"){
    try{const url=new URL(payload.checkoutUrl);if(url.origin==="https://checkout.stripe.com")setCheckoutUrl(url.toString());else setMessage("The checkout link was not from Stripe.");}
    catch{setMessage("Stripe returned an invalid checkout link.");}
   }else setMessage(result.content?.find(item=>item.type==="text")?.text??"No billing information returned.");
   setBusy(false);
  };
  app.connect().then(()=>void refresh()).catch(error=>setMessage(error instanceof Error?error.message:"Could not connect to host."));
 },[app]);
 async function refresh(){setBusy(true);setMessage("Refreshing plan and usage…");setCheckoutUrl("");
  try{await app.callServerTool({name:"get_my_plan",arguments:{}});}
  catch(error){setBusy(false);setMessage(error instanceof Error?error.message:"Could not load billing information.");}
 }
 async function upgrade(){setBusy(true);setMessage("Creating a Stripe test checkout…");setCheckoutUrl("");
  try{await app.callServerTool({name:"create_checkout_session",arguments:{planKey:selected}});}
  catch(error){setBusy(false);setMessage(error instanceof Error?error.message:"Could not create checkout.");}
 }
 const percent=plan?Math.min(100,Math.round((plan.used/Math.max(1,plan.monthlyLimit))*100)):0;
 return <main><h1>Plan and usage</h1><p>Usage is measured per company and enforced by the GearStock server.</p>
  {plan?<><section className="summary"><article><span>Current plan</span><strong>{plan.planKey.toUpperCase()}</strong></article>
   <article><span>Monthly usage</span><strong>{plan.used.toLocaleString()} / {plan.monthlyLimit.toLocaleString()}</strong></article>
   <article><span>Remaining</span><strong>{plan.remaining.toLocaleString()}</strong></article>
   <article><span>Status</span><strong>{plan.status}</strong></article></section>
   <div className="usage-track" aria-label={percent+" percent used"}><div className="usage-fill" style={{width:percent+"%"}}/></div>
   <p className="muted">Billing period end: {plan.currentPeriodEnd??"Not applicable"}</p>
   {plan.upgradeAvailable?<section><h2>Upgrade plan</h2><p>Checkout opens on Stripe. Payment details never enter this MCP app.</p>
    <select aria-label="Plan" value={selected} onChange={event=>setSelected(event.target.value as "pro"|"team")}><option value="pro">Pro</option><option value="team">Team</option></select>
    <button disabled={busy} onClick={()=>void upgrade()}>{busy?"Working…":"Create Stripe test checkout"}</button>
    {checkoutUrl?<p><a href={checkoutUrl} target="_blank" rel="noreferrer">Open hosted Stripe Checkout</a></p>:null}
   </section>:<p>Billing upgrades are managed through your external account portal.</p>}
  </>:<p>{message}</p>}
  <button disabled={busy} onClick={()=>void refresh()}>Refresh usage</button>
 </main>;
}
createRoot(document.getElementById("root")!).render(<Billing/>);
