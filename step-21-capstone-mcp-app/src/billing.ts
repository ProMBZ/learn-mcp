import {env} from "cloudflare:workers";
import {z} from "zod";
import type {McpServer} from "@modelcontextprotocol/server";
import {withTenantDatabase,lookupBillingOrgByCheckoutSession,lookupBillingOrgByCustomer,recordBillingCheckoutDirectory,recordBillingCustomerDirectory} from "./db";
import type {Env,TenantContext} from "./types";

const stripeEnv=env as unknown as Pick<Env,"STRIPE_SECRET_KEY"|"STRIPE_WEBHOOK_SECRET"|"STRIPE_PRICE_PRO"|"STRIPE_PRICE_TEAM"|"DISTRIBUTION_MODE">;
type PlanKey="free"|"pro"|"team";
interface CompanyPlan {planKey:PlanKey;status:string;monthlyToolLimit:number;currentPeriodEnd:string|null;}
interface UsageSnapshot {month:string;used:number;limit:number;remaining:number;}
interface StripeEvent {id:string;type:string;created:number;data?:{object?:Record<string,unknown>};}
const EXEMPT_TOOLS=new Set(["get_my_plan","create_checkout_session","create_billing_portal_session"]);

function asRecord(value:unknown):Record<string,unknown>{
 return typeof value==="object"&&value!==null?value as Record<string,unknown>:{};
}
function stripeObjectId(value:unknown):string|null{
 if(typeof value==="string"&&value.length>0)return value;
 const id=asRecord(value).id;
 return typeof id==="string"&&id.length>0?id:null;
}
function hex(bytes:ArrayBuffer):string{
 return Array.from(new Uint8Array(bytes)).map(value=>value.toString(16).padStart(2,"0")).join("");
}
function equalHex(left:string,right:string):boolean{
 if(left.length!==right.length)return false;
 let diff=0;
 for(let i=0;i<left.length;i++)diff|=left.charCodeAt(i)^right.charCodeAt(i);
 return diff===0;
}
function failure(message:string,data:Record<string,unknown>={}){
 return {isError:true,content:[{type:"text" as const,text:message}],structuredContent:data};
}
export function isStripeTestSecret(secret:string|undefined):boolean{
 return typeof secret==="string"&&/^sk_test_[A-Za-z0-9]+$/.test(secret);
}
export function planKeyForStripePrice(priceId:string|undefined,proPrice:string|undefined,teamPrice:string|undefined):PlanKey|null{
 if(priceId&&proPrice&&priceId===proPrice)return "pro";
 if(priceId&&teamPrice&&priceId===teamPrice)return "team";
 return null;
}
export async function verifyStripeSignature(payload:string,header:string|undefined,secret:string|undefined,nowSeconds=Math.floor(Date.now()/1000)):Promise<boolean>{
 if(!secret?.startsWith("whsec_")||secret.length<12||!header)return false;
 const parts=header.split(",").map(part=>part.trim());
 const timestampPart=parts.find(part=>part.startsWith("t="));
 const timestamp=timestampPart?Number(timestampPart.slice(2)):NaN;
 const signatures=parts.filter(part=>part.startsWith("v1=")).map(part=>part.slice(3)).filter(value=>/^[a-f0-9]{64}$/i.test(value));
 if(!Number.isInteger(timestamp)||Math.abs(nowSeconds-timestamp)>300||signatures.length===0)return false;
 try{
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const digest=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(timestamp+"."+payload));
  const expected=hex(digest);
  return signatures.some(signature=>equalHex(signature.toLowerCase(),expected));
 }catch{return false;}
}
export function stripeCheckoutPaymentSettled(eventType:string,paymentStatus:string):boolean{
 return eventType==="checkout.session.async_payment_succeeded"||paymentStatus==="paid"||paymentStatus==="no_payment_required";
}
export function shouldPreserveFreePlan(planKey:PlanKey,status:"active"|"past_due"):boolean{
 return planKey==="free"&&status!=="active";
}
function currentMonth():string{return new Date().toISOString().slice(0,7);}
async function getCompanyPlan(tenant:TenantContext):Promise<CompanyPlan>{
 return withTenantDatabase(tenant,async(client)=>{
  await client.query("INSERT INTO public.company_billing(org_id,plan_key,status) VALUES($1,'free','active') ON CONFLICT(org_id) DO NOTHING",[tenant.orgId]);
  const result=await client.query(
   "SELECT b.plan_key,b.status,p.monthly_tool_limit,b.current_period_end "+
   "FROM public.company_billing b JOIN public.billing_plans p ON p.plan_key=b.plan_key WHERE b.org_id=$1",
   [tenant.orgId]
  );
  const row=result.rows[0] as Record<string,unknown>|undefined;
  if(!row)throw new Error("The company billing plan could not be loaded.");
  return {
   planKey:String(row.plan_key) as PlanKey,status:String(row.status),
   monthlyToolLimit:Number(row.monthly_tool_limit),
   currentPeriodEnd:row.current_period_end?new Date(row.current_period_end as string|number).toISOString():null
  };
 });
}
async function usageRequest(tenant:TenantContext,path:"/usage"|"/consume",body:Record<string,unknown>):Promise<UsageSnapshot&{allowed?:boolean;reason?:string}>{
 const usageEnv=env as typeof env & {COMPANY_USAGE:DurableObjectNamespace};
 const stub=usageEnv.COMPANY_USAGE.get(usageEnv.COMPANY_USAGE.idFromName("gearstock-company-"+tenant.orgId));
 const response=await stub.fetch("https://company-usage"+path,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});
 const result=await response.json().catch(()=>({})) as Partial<UsageSnapshot>&{allowed?:boolean;reason?:string};
 if(!response.ok&&response.status!==429)throw new Error("The company usage meter is unavailable.");
 if(typeof result.used!=="number"||typeof result.limit!=="number"||typeof result.remaining!=="number"||typeof result.month!=="string"){
  throw new Error("The company usage meter returned an invalid response.");
 }
 return result as UsageSnapshot&{allowed?:boolean;reason?:string};
}
async function getUsageSnapshot(tenant:TenantContext,limit:number):Promise<UsageSnapshot>{
 return usageRequest(tenant,"/usage",{month:currentMonth(),limit});
}
export async function checkPlanAndConsumeToolCall(tenant:TenantContext,toolName:string):Promise<{allowed:boolean;message:string}>{
 if(EXEMPT_TOOLS.has(toolName))return {allowed:true,message:""};
 try{
  const plan=await getCompanyPlan(tenant);
  if(plan.status!=="active")return {allowed:false,message:"Company billing is "+plan.status+". A company administrator must restore an active plan before using GearStock tools."};
  const usage=await usageRequest(tenant,"/consume",{
   month:currentMonth(),limit:plan.monthlyToolLimit,requestId:tenant.requestId+":"+toolName
  });
  if(usage.allowed!==true)return {allowed:false,message:"The company has reached its monthly tool allowance ("+usage.used+"/"+usage.limit+"). An administrator can upgrade the plan or wait for the monthly reset."};
  return {allowed:true,message:""};
 }catch(error){
  console.error("Company billing check failed",{toolName,errorType:error instanceof Error?error.name:"unknown"});
  return {allowed:false,message:"Company billing and usage could not be verified. No tool action was run."};
 }
}
async function createCheckoutSession(tenant:TenantContext,planKey:"pro"|"team"):Promise<{checkoutUrl:string;sessionId:string}>{
 if(stripeEnv.DISTRIBUTION_MODE==="public")throw new Error("Checkout is disabled in public distribution mode. Manage company billing through your external account portal.");
 if(!isStripeTestSecret(stripeEnv.STRIPE_SECRET_KEY))throw new Error("Stripe must use a test-mode secret key beginning with sk_test_. Live-mode billing is disabled.");
 const priceId=planKey==="pro"?stripeEnv.STRIPE_PRICE_PRO:stripeEnv.STRIPE_PRICE_TEAM;
 if(!/^price_[A-Za-z0-9]+$/.test(priceId??""))throw new Error("The selected Stripe test Price ID is not configured.");
 const existing=await withTenantDatabase(tenant,async(client)=>{
  const result=await client.query("SELECT stripe_customer_id,stripe_subscription_id FROM public.company_billing WHERE org_id=$1",[tenant.orgId]);
  const open=await client.query("SELECT session_id FROM public.billing_checkout_sessions WHERE org_id=$1 AND status='open' LIMIT 1",[tenant.orgId]);
  return {billing:result.rows[0] as {stripe_customer_id?:string|null;stripe_subscription_id?:string|null}|undefined,hasOpenCheckout:open.rowCount===1};
 });
 if(existing.billing?.stripe_customer_id||existing.billing?.stripe_subscription_id){
  throw new Error("This shop already has a Stripe customer or subscription. Use the billing portal instead of creating a second subscription.");
 }
 if(existing.hasOpenCheckout){
  throw new Error("This shop already has an open Stripe Checkout session. Complete it or wait for Stripe to expire it before trying again.");
 }
 const baseUrl=new URL(env.PUBLIC_BASE_URL).origin;
 const params=new URLSearchParams();
 params.set("mode","subscription");
 params.set("line_items[0][price]",priceId);
 params.set("line_items[0][quantity]","1");
 params.set("success_url",baseUrl+"/billing/success?session_id={CHECKOUT_SESSION_ID}");
 params.set("cancel_url",baseUrl+"/billing/cancel");
 params.set("billing_address_collection","auto");
 const response=await fetch("https://api.stripe.com/v1/checkout/sessions",{
  method:"POST",headers:{"authorization":"Bearer "+stripeEnv.STRIPE_SECRET_KEY,"content-type":"application/x-www-form-urlencoded","idempotency-key":"gearstock-"+tenant.orgId+"-"+tenant.requestId+"-"+planKey},body:params
 });
 const body=await response.json().catch(()=>({})) as Record<string,unknown>;
 if(!response.ok)throw new Error("Stripe could not create a test checkout session. Check the test Price ID and account configuration.");
 const sessionId=typeof body.id==="string"?body.id:"";
 const url=typeof body.url==="string"?body.url:"";
 if(!sessionId||!url||new URL(url).origin!=="https://checkout.stripe.com")throw new Error("Stripe returned an invalid hosted checkout URL.");
 await withTenantDatabase(tenant,async(client)=>{
  await client.query(
   "INSERT INTO public.billing_checkout_sessions(org_id,session_id,plan_key,stripe_price_id,created_by,status,created_at) VALUES($1,$2,$3,$4,$5,'open',now())",
   [tenant.orgId,sessionId,planKey,priceId,tenant.userId]
  );
 });
 await recordBillingCheckoutDirectory(tenant,sessionId);
 return {checkoutUrl:url,sessionId};
}
async function createBillingPortalSession(tenant:TenantContext):Promise<string>{
 if(stripeEnv.DISTRIBUTION_MODE==="public")throw new Error("Billing portal links are disabled in public distribution mode.");
 if(!isStripeTestSecret(stripeEnv.STRIPE_SECRET_KEY))throw new Error("Stripe must use a test-mode secret key beginning with sk_test_.");
 const customerId=await withTenantDatabase(tenant,async(client)=>{
  const result=await client.query("SELECT stripe_customer_id FROM public.company_billing WHERE org_id=$1",[tenant.orgId]);
  const value=result.rows[0]?.stripe_customer_id;
  return typeof value==="string"?value:null;
 });
 if(!customerId)throw new Error("This shop has no Stripe customer yet. Upgrade to Pro or Team first.");
 const params=new URLSearchParams();
 params.set("customer",customerId);
 params.set("return_url",new URL(env.PUBLIC_BASE_URL).origin+"/billing/success");
 const response=await fetch("https://api.stripe.com/v1/billing_portal/sessions",{
  method:"POST",
  headers:{"authorization":"Bearer "+stripeEnv.STRIPE_SECRET_KEY,"content-type":"application/x-www-form-urlencoded"},
  body:params
 });
 const body=await response.json().catch(()=>({})) as Record<string,unknown>;
 if(!response.ok)throw new Error("Stripe could not create a billing portal session. Confirm the test customer portal is enabled in Stripe Dashboard.");
 const url=typeof body.url==="string"?body.url:"";
 if(!url||new URL(url).origin!=="https://billing.stripe.com")throw new Error("Stripe returned an invalid billing portal URL.");
 return url;
}
export function registerBillingTools(server:McpServer,tenant:TenantContext):void{
 server.registerTool("get_my_plan",{
  title:"View GearStock plan and usage",
  description:"Show this shop's subscription, monthly tool allowance and usage. Plan and usage are company-scoped.",
  inputSchema:z.object({}),
  outputSchema:z.object({planKey:z.enum(["free","pro","team"]),status:z.string(),monthlyLimit:z.number(),used:z.number(),remaining:z.number(),currentPeriodEnd:z.string().nullable(),upgradeAvailable:z.boolean()}),
  annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}
 },async()=>{
  try{
   const plan=await getCompanyPlan(tenant);
   const usage=await getUsageSnapshot(tenant,plan.monthlyToolLimit);
   return {content:[{type:"text" as const,text:"This shop is on the "+plan.planKey+" plan and has used "+usage.used+" of "+usage.limit+" tool calls this month."}],
    structuredContent:{planKey:plan.planKey,status:plan.status,monthlyLimit:usage.limit,used:usage.used,remaining:usage.remaining,currentPeriodEnd:plan.currentPeriodEnd,upgradeAvailable:stripeEnv.DISTRIBUTION_MODE!=="public"}};
  }catch(error){return failure("Could not load company billing: "+(error instanceof Error?error.message:"billing error"),{planKey:"free",status:"unknown",monthlyLimit:0,used:0,remaining:0,currentPeriodEnd:null,upgradeAvailable:stripeEnv.DISTRIBUTION_MODE!=="public"});}
 });
 if(stripeEnv.DISTRIBUTION_MODE!=="public")server.registerTool("create_checkout_session",{
  title:"Create a Stripe test-mode upgrade link",
  description:"Create a hosted Stripe Checkout link for a company manager to upgrade the selected shop to Pro or Team. The user must complete hosted checkout outside the chat. Live-mode Stripe keys are rejected.",
  inputSchema:z.object({planKey:z.enum(["pro","team"])}),
  outputSchema:z.object({planKey:z.enum(["pro","team"]),checkoutUrl:z.string(),sessionId:z.string()}),
  annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:true}
 },async({planKey})=>{
  try{
   const result=await createCheckoutSession(tenant,planKey);
   return {content:[{type:"text" as const,text:"Stripe test checkout is ready. Open the hosted link outside the chat to review and complete the upgrade: "+result.checkoutUrl}],
    structuredContent:{planKey,checkoutUrl:result.checkoutUrl,sessionId:result.sessionId}};
  }catch(error){return failure("Could not create the Stripe test checkout: "+(error instanceof Error?error.message:"billing error"),{planKey,checkoutUrl:"",sessionId:""});}
 });
 server.registerTool("create_billing_portal_session",{
  title:"Manage the shop's Stripe subscription",
  description:"Create a Stripe test-mode Customer Portal link so a manager can update payment details or manage/cancel the shop's existing subscription. The link opens outside the chat.",
  inputSchema:z.object({}),
  outputSchema:z.object({portalUrl:z.string()}),
  annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:true}
 },async()=>{
  try{
   const portalUrl=await createBillingPortalSession(tenant);
   return {content:[{type:"text" as const,text:"Open this Stripe test-mode customer portal link to manage the shop's subscription: "+portalUrl}],
    structuredContent:{portalUrl}};
  }catch(error){return failure("Could not create the Stripe billing portal: "+(error instanceof Error?error.message:"billing error"),{portalUrl:""});}
 });
}
function stripeSubscriptionPriceId(value:Record<string,unknown>):string|null{
 const items=asRecord(value.items).data;
 if(!Array.isArray(items)||items.length===0)return null;
 const price=asRecord(asRecord(items[0]).price);
 return typeof price.id==="string"?price.id:null;
}
export function stripeInvoiceSubscriptionId(value:Record<string,unknown>):string|null{
 const parent=asRecord(value.parent);
 const details=asRecord(parent.subscription_details);
 return stripeObjectId(value.subscription)??stripeObjectId(details.subscription);
}
export function billingStatusFromStripe(status:string):"active"|"past_due"{
 return status==="active"||status==="trialing"?"active":"past_due";
}
function stripeSubscriptionPeriodEnd(value:Record<string,unknown>):string|null{
 const items=asRecord(value.items).data;
 const first=Array.isArray(items)&&items.length>0?asRecord(items[0]):{};
 const seconds=typeof first.current_period_end==="number"?first.current_period_end:
  typeof value.current_period_end==="number"?value.current_period_end:null;
 return seconds===null?null:new Date(seconds*1000).toISOString();
}
async function applyStripeEvent(tenant:TenantContext,event:StripeEvent,object:Record<string,unknown>):Promise<"processed"|"duplicate"|"stale">{
 return withTenantDatabase(tenant,async(client)=>{
  await client.query("INSERT INTO public.company_billing(org_id,plan_key,status) VALUES($1,'free','active') ON CONFLICT(org_id) DO NOTHING",[tenant.orgId]);
  const inserted=await client.query(
   "INSERT INTO public.stripe_webhook_events(event_id,org_id,event_created,received_at) VALUES($1,$2,$3,now()) ON CONFLICT(event_id) DO NOTHING RETURNING event_id",
   [event.id,tenant.orgId,event.created]
  );
  if(inserted.rowCount!==1)return "duplicate";
  const current=await client.query(
   "SELECT last_stripe_event_created,stripe_subscription_id,plan_key FROM public.company_billing WHERE org_id=$1 FOR UPDATE",
   [tenant.orgId]
  );
  const currentSubscriptionId=typeof current.rows[0]?.stripe_subscription_id==="string"?current.rows[0].stripe_subscription_id:null;
  const currentPlanKey=String(current.rows[0]?.plan_key??"free") as PlanKey;
  const last=Number(current.rows[0]?.last_stripe_event_created??0);
  if(event.created<last)return "stale";

  if(event.type==="checkout.session.completed"||event.type==="checkout.session.async_payment_succeeded"){
   const sessionId=typeof object.id==="string"?object.id:"";
   const checkout=await client.query(
    "SELECT plan_key,status FROM public.billing_checkout_sessions WHERE org_id=$1 AND session_id=$2 FOR UPDATE",
    [tenant.orgId,sessionId]
   );
   if(checkout.rowCount!==1)throw new Error("Signed Stripe checkout event does not match a session created for this shop.");
   if(checkout.rows[0].status==="expired")return "stale";
   const planKey=String(checkout.rows[0].plan_key) as PlanKey;
   const customerId=stripeObjectId(object.customer);
   const subscriptionId=stripeObjectId(object.subscription);
   const paymentStatus=String(object.payment_status??"");
   const paymentSettled=stripeCheckoutPaymentSettled(event.type,paymentStatus);
   if(paymentSettled){
    await client.query(
     "UPDATE public.company_billing SET plan_key=$2,status='active',stripe_customer_id=$3,stripe_subscription_id=$4,last_stripe_event_created=$5,updated_at=now() WHERE org_id=$1",
     [tenant.orgId,planKey,customerId,subscriptionId,event.created]
    );
   }else{
    // Preserve the existing Free plan until Stripe confirms that payment settled.
    // Keep Stripe IDs so a manager can repair a pending payment in the customer portal.
    await client.query(
     "UPDATE public.company_billing SET stripe_customer_id=COALESCE(stripe_customer_id,$2),stripe_subscription_id=$3,last_stripe_event_created=$4,updated_at=now() WHERE org_id=$1",
     [tenant.orgId,customerId,subscriptionId,event.created]
    );
   }
   await client.query(
    "UPDATE public.billing_checkout_sessions SET status='completed',processed_at=now() WHERE org_id=$1 AND session_id=$2",
    [tenant.orgId,sessionId]
   );
  }else if(event.type==="checkout.session.async_payment_failed"){
   const sessionId=typeof object.id==="string"?object.id:"";
   // A failed upgrade attempt must not suspend the shop's existing Free allowance.
   await client.query(
    "UPDATE public.company_billing SET last_stripe_event_created=$2,updated_at=now() WHERE org_id=$1",
    [tenant.orgId,event.created]
   );
   await client.query(
    "UPDATE public.billing_checkout_sessions SET status='expired',processed_at=now() WHERE org_id=$1 AND session_id=$2",
    [tenant.orgId,sessionId]
   );
  }else if(event.type==="checkout.session.expired"){
   const sessionId=typeof object.id==="string"?object.id:"";
   await client.query(
    "UPDATE public.billing_checkout_sessions SET status='expired',processed_at=now() WHERE org_id=$1 AND session_id=$2 AND status='open'",
    [tenant.orgId,sessionId]
   );
  }else if(event.type==="customer.subscription.deleted"){
   if(stripeObjectId(object.id)!==currentSubscriptionId)return "stale";
   await client.query(
    "UPDATE public.company_billing SET plan_key='free',status='active',stripe_customer_id=NULL,stripe_subscription_id=NULL,current_period_end=NULL,last_stripe_event_created=$2,updated_at=now() WHERE org_id=$1",
    [tenant.orgId,event.created]
   );
  }else if(event.type==="customer.subscription.created"||event.type==="customer.subscription.updated"||event.type==="customer.subscription.paused"||event.type==="customer.subscription.resumed"){
   const subscriptionId=stripeObjectId(object.id);
   if(!subscriptionId)throw new Error("Stripe subscription event is missing its subscription ID.");
   if(currentSubscriptionId&&currentSubscriptionId!==subscriptionId)return "stale";
   const priceId=stripeSubscriptionPriceId(object);
   const planKey=planKeyForStripePrice(priceId??undefined,stripeEnv.STRIPE_PRICE_PRO,stripeEnv.STRIPE_PRICE_TEAM);
   if(!planKey)throw new Error("Stripe subscription references an unconfigured test Price ID.");
   const status=billingStatusFromStripe(String(object.status??""));
   const periodEnd=stripeSubscriptionPeriodEnd(object);
   if(shouldPreserveFreePlan(currentPlanKey,status)){
    await client.query(
     "UPDATE public.company_billing SET stripe_customer_id=COALESCE(stripe_customer_id,$2),stripe_subscription_id=$3,current_period_end=$4,last_stripe_event_created=$5,updated_at=now() WHERE org_id=$1",
     [tenant.orgId,stripeObjectId(object.customer),subscriptionId,periodEnd,event.created]
    );
   }else{
    await client.query(
     "UPDATE public.company_billing SET plan_key=$2,status=$3,stripe_customer_id=COALESCE(stripe_customer_id,$4),stripe_subscription_id=$5,current_period_end=$6,last_stripe_event_created=$7,updated_at=now() WHERE org_id=$1",
     [tenant.orgId,planKey,status,stripeObjectId(object.customer),subscriptionId,periodEnd,event.created]
    );
   }
  }else if(event.type==="invoice.payment_failed"||event.type==="invoice.payment_succeeded"||event.type==="invoice.paid"){
   const invoiceSubscriptionId=stripeInvoiceSubscriptionId(object);
   if(!invoiceSubscriptionId||invoiceSubscriptionId!==currentSubscriptionId)return "stale";
   const nextStatus=event.type==="invoice.payment_failed"?"past_due":"active";
   if(shouldPreserveFreePlan(currentPlanKey,nextStatus)){
    await client.query(
     "UPDATE public.company_billing SET last_stripe_event_created=$2,updated_at=now() WHERE org_id=$1",
     [tenant.orgId,event.created]
    );
   }else{
    await client.query(
     "UPDATE public.company_billing SET status=$2,last_stripe_event_created=$3,updated_at=now() WHERE org_id=$1",
     [tenant.orgId,nextStatus,event.created]
    );
   }
  }
  return "processed";
 });
}
export async function handleStripeWebhook(request:Request,bindings:Env):Promise<Response>{
 if(request.method!=="POST")return new Response("Method not allowed.",{status:405});
 if(!isStripeTestSecret(bindings.STRIPE_SECRET_KEY)||!bindings.STRIPE_WEBHOOK_SECRET?.startsWith("whsec_"))return Response.json({error:"Stripe test-mode webhook configuration is missing."},{status:503});
 const payload=await request.text();
 const signature=request.headers.get("stripe-signature")??undefined;
 if(!await verifyStripeSignature(payload,signature,bindings.STRIPE_WEBHOOK_SECRET))return Response.json({error:"Invalid Stripe webhook signature."},{status:400});
 let event:StripeEvent;
 try{event=JSON.parse(payload) as StripeEvent;}catch{return Response.json({error:"Invalid Stripe event body."},{status:400});}
 if(!event||typeof event.id!=="string"||typeof event.type!=="string"||!Number.isInteger(event.created))return Response.json({error:"Invalid Stripe event envelope."},{status:400});
 const object=asRecord(event.data?.object);
 const supported=new Set(["checkout.session.completed","checkout.session.async_payment_succeeded","checkout.session.async_payment_failed","checkout.session.expired","customer.subscription.created","customer.subscription.updated","customer.subscription.deleted","customer.subscription.paused","customer.subscription.resumed","invoice.payment_failed","invoice.payment_succeeded","invoice.paid"]);
 if(!supported.has(event.type))return Response.json({received:true,ignored:true});
 let orgId:string|null=null;
 let customerId:string|null=null;
 if(event.type==="checkout.session.completed"||event.type==="checkout.session.async_payment_succeeded"||event.type==="checkout.session.async_payment_failed"||event.type==="checkout.session.expired"){
  const sessionId=typeof object.id==="string"?object.id:"";
  if(!sessionId)return Response.json({error:"Stripe checkout session ID is missing."},{status:400});
  orgId=await lookupBillingOrgByCheckoutSession(sessionId);
  customerId=stripeObjectId(object.customer);
 }else{
  customerId=stripeObjectId(object.customer);
  if(!customerId)return Response.json({error:"Stripe customer ID is missing."},{status:400});
  orgId=await lookupBillingOrgByCustomer(customerId);
 }
 if(!orgId)return Response.json({error:"The Stripe event is not linked to a GearStock checkout. Stripe may retry after the mapping is available."},{status:503});
 try{
  const tenant:TenantContext={orgId,userId:"system:stripe-webhook",role:"manager",requestId:"stripe:"+event.id};
  if(customerId)await recordBillingCustomerDirectory(tenant,customerId);
  const outcome=await applyStripeEvent(tenant,event,object);
  return Response.json({received:true,outcome});
 }catch(error){
  console.error("Stripe webhook processing failed",{eventId:event.id,eventType:event.type,errorType:error instanceof Error?error.name:"unknown"});
  return Response.json({error:"Stripe webhook processing failed; Stripe may retry this event."},{status:503});
 }
}
export function billingReturnPage(kind:"success"|"cancel"):Response{
 const title=kind==="success"?"Checkout submitted":"Checkout cancelled";
 const message=kind==="success"?"Stripe has received the checkout. GearStock updates the shop plan after the signed webhook is processed. You may return to your AI client and ask for the plan status.":"No subscription change was made. You can return to your AI client and try again later.";
 return new Response("<!doctype html><html lang=\"en\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>"+title+"</title><main><h1>"+title+"</h1><p>"+message+"</p></main></html>",{headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-store"}});
}
