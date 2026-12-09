import React,{useEffect,useState} from "react";
import {createRoot} from "react-dom/client";
import {App} from "@modelcontextprotocol/ext-apps";
import "./styles.css";
type Plan={planKey:"free"|"pro"|"team";plan?:"free"|"pro"|"team";status:string;monthlyLimit:number;limit?:number;used:number;remaining:number;currentPeriodEnd:string|null;periodEnd?:string|null;currency?:string;upgradeAvailable:boolean};
function Billing(){
 const [plan,setPlan]=useState<Plan|null>(null);const [selected,setSelected]=useState<"pro"|"team">("pro");
 const [checkoutUrl,setCheckoutUrl]=useState("");const [message,setMessage]=useState("Loading company usage…");const [busy,setBusy]=useState(false);
 const [app]=useState(()=>new App({name:"GearStock Billing",version:"1.0.0"}));
 useEffect(()=>{
  app.ontoolresult=result=>{
   const payload=result.structuredContent as Partial<Plan>&{checkoutUrl?:string}|undefined;
   if((payload?.plan||payload?.planKey)&&typeof payload.used==="number"){setPlan(payload as Plan);setMessage("");}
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
 const displayPlan=plan?.plan??plan?.planKey??"free";
 const limit=plan?.limit??plan?.monthlyLimit??0;
 const periodEnd=plan?.periodEnd??plan?.currentPeriodEnd??null;
 const periodDate=periodEnd?new Date(periodEnd):null;
 const periodText=periodDate&&!Number.isNaN(periodDate.getTime())?periodDate.toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"}):"About 1 month";
 const percent=plan?Math.min(100,Math.round((plan.used/Math.max(1,limit))*100)):0;
 return <main className="billing-shell">
  <header className="billing-header"><div><span className="eyebrow">GEARSTOCK BILLING</span><h1>Plan &amp; usage</h1><p>Simple, transparent limits for your connected company workspace.</p></div><span className={plan?.status==="active"?"status-pill live":"status-pill"}><i/> {plan?.status??"Loading"}</span></header>
  {plan?<>
   <section className="billing-hero"><div><span className="label">Current plan</span><strong className="plan-name">{displayPlan.toUpperCase()}</strong><span className="plan-copy">Company-wide MCP usage allowance</span></div><div className="hero-number"><span>Remaining</span><strong>{plan.remaining.toLocaleString()}</strong><small>{plan.currency??"USD"} calls</small></div></section>
   <section className="summary" aria-label="Plan summary"><article><span>Used</span><strong>{plan.used.toLocaleString()}</strong><small>this period</small></article><article><span>Limit</span><strong>{limit.toLocaleString()}</strong><small>monthly calls</small></article><article><span>Currency</span><strong>{plan.currency??"USD"}</strong><small>billing currency</small></article><article><span>Billing period</span><strong>{periodText}</strong><small>{periodDate&&!Number.isNaN(periodDate.getTime())?"Stripe renewal date":"monthly cycle · date pending"}</small></article></section>
   <section className="usage-card"><div className="usage-heading"><div><h2>Usage this month</h2><p>{plan.used.toLocaleString()} of {limit.toLocaleString()} calls used</p></div><strong>{percent}%</strong></div><div className="usage-track" aria-label={percent+" percent used"} role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}><div className="usage-fill" style={{width:percent+"%"}}/></div><p className="muted">This is a monthly allowance. Your usage resets in about one month, or on the Stripe renewal date when available.</p></section>
   {plan.upgradeAvailable?<section className="upgrade-card"><div><span className="label">Need more room?</span><h2>Upgrade your workspace</h2><p>Choose a plan in Stripe test mode. Payment details never enter this MCP app.</p></div><div className="upgrade-actions"><select aria-label="Upgrade plan" value={selected} onChange={event=>setSelected(event.target.value as "pro"|"team")}><option value="pro">Pro plan</option><option value="team">Team plan</option></select><button disabled={busy} onClick={()=>void upgrade()}>{busy?"Preparing checkout…":"Open Stripe checkout"}</button>{checkoutUrl?<a className="checkout-link" href={checkoutUrl} target="_blank" rel="noreferrer">Continue securely in Stripe ↗</a>:null}</div></section>:<p className="muted">Billing upgrades are managed through your external account portal.</p>}
  </>:<section className="empty-state"><div className="spinner" aria-hidden="true"/><p>{message}</p></section>}
  {message&&plan?<p className="message" role="status">{message}</p>:null}<button className="secondary refresh-button" disabled={busy} onClick={()=>void refresh()}>{busy?"Refreshing…":"Refresh usage"}</button>
 </main>;
}
createRoot(document.getElementById("root")!).render(<Billing/>);
