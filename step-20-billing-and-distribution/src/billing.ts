import {env} from "cloudflare:workers";
import {registerAppResource,registerAppTool,RESOURCE_MIME_TYPE} from "@modelcontextprotocol/ext-apps/server";
import type {McpServer} from "@modelcontextprotocol/server";
import {z} from "zod";
import {BILLING_WIDGET_HTML} from "./generated/widgets";
import {withTenantDatabase,lookupBillingOrgByCheckoutSession,lookupBillingOrgByCustomer,recordBillingCheckoutDirectory,recordBillingCustomerDirectory} from "./db";
import {tenantObjectName} from "./tenant";
import type {Env,TenantContext} from "./types";

const stripeEnv=env as unknown as {STRIPE_SECRET_KEY:string;STRIPE_WEBHOOK_SECRET:string;STRIPE_PRICE_PRO:string;STRIPE_PRICE_TEAM:string;DISTRIBUTION_MODE:string};
type PlanKey="free"|"pro"|"team";
interface CompanyPlan {planKey:PlanKey;status:string;monthlyToolLimit:number;currentPeriodEnd:string|null;stripeCustomerId:string|null;stripeSubscriptionId:string|null;}
interface UsageSnapshot {month:string;used:number;limit:number;remaining:number;}
interface StripeEvent {id:string;type:string;created:number;data?:{object?:Record<string,unknown>};}
const EXEMPT_TOOLS=new Set(["get_my_plan","create_checkout_session"]);
function failure(message:string,data:Record<string,unknown>={}){
 return {isError:true,content:[{type:"text" as const,text:message}],structuredContent:data};
}
function currentMonth():string{return new Date().toISOString().slice(0,7);}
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
export function isStripeTestSecret(secret:string|undefined):boolean{
 return typeof secret==="string"&&secret.startsWith("sk_test_")&&secret.length>16;
}
export function planKeyForStripePrice(priceId:string|undefined,proPrice:string|undefined,teamPrice:string|undefined):PlanKey|null{
 if(priceId&&proPrice&&priceId===proPrice)return "pro";
 if(priceId&&teamPrice&&priceId===teamPrice)return "team";
 return null;
}
export async function verifyStripeSignature(payload:string,header:string|undefined,secret:string|undefined,nowSeconds=Math.floor(Date.now()/1000)):Promise<boolean>{
 if(!secret?.startsWith("whsec_")||!header)return false;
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
async function getCompanyPlan(tenant:TenantContext):Promise<CompanyPlan>{
 return withTenantDatabase(tenant,async(client)=>{
  await client.query("INSERT INTO public.company_billing(org_id,plan_key,status) VALUES($1,'free','active') ON CONFLICT(org_id) DO NOTHING",[tenant.orgId]);
  const result=await client.query(
   "SELECT b.plan_key,b.status,p.monthly_tool_limit,b.current_period_end,b.stripe_customer_id,b.stripe_subscription_id "+
   "FROM public.company_billing b JOIN public.billing_plans p ON p.plan_key=b.plan_key WHERE b.org_id=$1",
   [tenant.orgId]
  );
  const row=result.rows[0] as Record<string,unknown>|undefined;
  if(!row)throw new Error("The company billing plan could not be loaded.");
  return {
   planKey:String(row.plan_key) as PlanKey,
   status:String(row.status),
   monthlyToolLimit:Number(row.monthly_tool_limit),
   currentPeriodEnd:row.current_period_end?new Date(row.current_period_end as string|number).toISOString():null,
   stripeCustomerId:typeof row.stripe_customer_id==="string"?row.stripe_customer_id:null,
   stripeSubscriptionId:typeof row.stripe_subscription_id==="string"?row.stripe_subscription_id:null
  };
 });
}
async function usageRequest(tenant:TenantContext,path:"/usage"|"/consume",body:Record<string,unknown>):Promise<UsageSnapshot&{allowed?:boolean;reason?:string}>{
 const stub=env.COMPANY_USAGE.get(env.COMPANY_USAGE.idFromName(tenantObjectName(tenant)));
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
function upgradeAvailableFor(planKey:PlanKey):boolean{
 return stripeEnv.DISTRIBUTION_MODE!=="public"&&planKey==="free";
}
async function stripeSubscriptionPeriodEnd(subscriptionId:string|null):Promise<string|null>{
 if(!subscriptionId||!isStripeTestSecret(stripeEnv.STRIPE_SECRET_KEY))return null;
 try{
  const response=await fetch("https://api.stripe.com/v1/subscriptions/"+encodeURIComponent(subscriptionId),{headers:{"authorization":"Bearer "+stripeEnv.STRIPE_SECRET_KEY}});
  if(!response.ok)return null;
  const body=await response.json().catch(()=>({})) as Record<string,unknown>;
  return typeof body.current_period_end==="number"?new Date(body.current_period_end*1000).toISOString():null;
 }catch{return null;}
}
export async function checkPlanAndConsumeToolCall(tenant:TenantContext,toolName:string):Promise<{allowed:boolean;message:string}>{
 if(EXEMPT_TOOLS.has(toolName))return {allowed:true,message:""};
 try{
  const plan=await getCompanyPlan(tenant);
  if(plan.status!=="active")return {allowed:false,message:"Company billing is "+plan.status+". A company administrator must restore an active plan before using GearStock tools."};
  const usage=await usageRequest(tenant,"/consume",{
   month:currentMonth(),limit:plan.monthlyToolLimit,requestId:tenant.requestId+":"+toolName+":"+crypto.randomUUID()
  });
  if(usage.allowed!==true)return {allowed:false,message:"The company has reached its monthly tool allowance ("+usage.used+"/"+usage.limit+"). An administrator can upgrade the plan or wait for the monthly reset."};
  return {allowed:true,message:""};
 }catch(error){
  console.error("Company billing check failed",{toolName,errorType:error instanceof Error?error.name:"unknown"});
  return {allowed:false,message:"Company billing and usage could not be verified. No tool action was run."};
 }
}
export async function assertCompanyPlanAllowsWork(tenant:TenantContext):Promise<void>{
 const plan=await getCompanyPlan(tenant);
 if(plan.status!=="active")throw new Error("This queued action stopped because the company's GearStock subscription is not active.");
}
async function createCheckoutSession(tenant:TenantContext,planKey:"pro"|"team"):Promise<{checkoutUrl:string;sessionId:string}>{
 if(stripeEnv.DISTRIBUTION_MODE==="public")throw new Error("Checkout is disabled in public distribution mode. Manage company billing through your external account portal.");
 if(!isStripeTestSecret(stripeEnv.STRIPE_SECRET_KEY))throw new Error("Stripe is not configured with a test-mode secret key. Live-mode billing is disabled in this step.");
 const priceId=planKey==="pro"?stripeEnv.STRIPE_PRICE_PRO:stripeEnv.STRIPE_PRICE_TEAM;
 if(!/^price_[A-Za-z0-9]+$/.test(priceId??""))throw new Error("The selected Stripe test Price ID is not configured.");
 const baseUrl=new URL(env.PUBLIC_BASE_URL).origin;
 const params=new URLSearchParams();
 params.set("mode","subscription");
 params.set("line_items[0][price]",priceId);
 params.set("line_items[0][quantity]","1");
 params.set("success_url",baseUrl+"/billing/success?session_id={CHECKOUT_SESSION_ID}");
 params.set("cancel_url",baseUrl+"/billing/cancel");
 params.set("billing_address_collection","auto");
 const response=await fetch("https://api.stripe.com/v1/checkout/sessions",{
  method:"POST",
  headers:{"authorization":"Bearer "+stripeEnv.STRIPE_SECRET_KEY,"content-type":"application/x-www-form-urlencoded"},
  body:params
 });
 const body=await response.json().catch(()=>({})) as Record<string,unknown>;
 if(!response.ok)throw new Error("Stripe could not create a checkout session. Check the test Price ID and Stripe account configuration.");
 const sessionId=typeof body.id==="string"?body.id:"";
 const url=typeof body.url==="string"?body.url:"";
 if(!sessionId||!url||new URL(url).origin!=="https://checkout.stripe.com")throw new Error("Stripe returned an invalid hosted checkout URL.");
 await withTenantDatabase(tenant,async(client)=>{
  await client.query(
   "INSERT INTO public.billing_checkout_sessions(org_id,session_id,plan_key,stripe_price_id,created_by,status,created_at) VALUES($1,$2,$3,$4,$5,'open',now())",
   [tenant.orgId,sessionId,planKey,priceId,tenant.userId]
  );
 });
 await recordBillingCheckoutDirectory(sessionId,tenant.orgId);
 return {checkoutUrl:url,sessionId};
}
export function registerBillingTools(server:McpServer,tenant:TenantContext):void{
 const uri="ui://gearstock/billing.html";
 registerAppResource(server,"GearStock billing and usage",uri,{mimeType:RESOURCE_MIME_TYPE},async()=>({
  contents:[{uri,mimeType:RESOURCE_MIME_TYPE,text:BILLING_WIDGET_HTML}]
 }));
 registerAppTool(server,"get_my_plan",{
  title:"View GearStock plan and usage",
  description:"Show the selected company's plan, monthly tool usage and remaining allowance. Use when the user asks about billing, usage or plan limits.",
  inputSchema:z.object({}),
  outputSchema:z.object({
   planKey:z.enum(["free","pro","team"]),plan:z.enum(["free","pro","team"]),status:z.string(),
   monthlyLimit:z.number(),limit:z.number(),used:z.number(),remaining:z.number(),
   currentPeriodEnd:z.string().nullable(),periodEnd:z.string().nullable(),currency:z.string(),upgradeAvailable:z.boolean()
  }),
  annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false},
  _meta:{ui:{resourceUri:uri}}
 },async()=>{
  try{
   const plan=await getCompanyPlan(tenant);
   const usage=await getUsageSnapshot(tenant,plan.monthlyToolLimit);
   const periodEnd=plan.currentPeriodEnd??await stripeSubscriptionPeriodEnd(plan.stripeSubscriptionId);
   const upgradeAvailable=upgradeAvailableFor(plan.planKey);
   const details={planKey:plan.planKey,plan:plan.planKey,status:plan.status,monthlyLimit:usage.limit,limit:usage.limit,used:usage.used,remaining:usage.remaining,currentPeriodEnd:periodEnd,periodEnd,currency:"USD",upgradeAvailable};
   return {content:[{type:"text",text:[
    "GearStock plan and usage",
    "plan: "+details.plan,
    "used: "+details.used,
    "limit: "+details.limit,
    "remaining: "+details.remaining,
    "periodEnd: "+(details.periodEnd??"null"),
    "currency: "+details.currency,
    "upgradeAvailable: "+details.upgradeAvailable,
    "usageScope: all non-exempt MCP tools; get_my_plan and create_checkout_session do not consume allowance"
   ].join("\\n")}],structuredContent:details};
  }catch(error){return failure("Could not load company billing: "+(error instanceof Error?error.message:"billing error"),{planKey:"free",plan:"free",status:"unknown",monthlyLimit:0,limit:0,used:0,remaining:0,currentPeriodEnd:null,periodEnd:null,currency:"USD",upgradeAvailable:false});}
 });
 if(stripeEnv.DISTRIBUTION_MODE!=="public")server.registerTool("create_checkout_session",{
  title:"Create a Stripe test-mode upgrade link",
  description:"Create a hosted Stripe Checkout link for a company administrator to upgrade the selected company to Pro or Team. This creates a test-mode subscription checkout session; it does not charge until the administrator completes checkout on Stripe.",
  inputSchema:z.object({planKey:z.enum(["pro","team"])}),
  outputSchema:z.object({planKey:z.enum(["pro","team"]),checkoutUrl:z.string().url(),sessionId:z.string()}),
  annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:true}
 },async({planKey})=>{
  try{
   const result=await createCheckoutSession(tenant,planKey);
   return {content:[{type:"text",text:"Stripe test checkout is ready. Open this hosted link outside the chat to review and complete the upgrade: "+result.checkoutUrl}],
    structuredContent:{planKey,checkoutUrl:result.checkoutUrl,sessionId:result.sessionId}};
  }catch(error){return failure("Could not create the Stripe test checkout: "+(error instanceof Error?error.message:"billing error"),{planKey,checkoutUrl:"",sessionId:""});}
 });
}
function stripeSubscriptionPriceId(value:Record<string,unknown>):string|null{
 const items=asRecord(value.items).data;
 if(!Array.isArray(items)||items.length===0)return null;
 const price=asRecord(asRecord(items[0]).price);
 return typeof price.id==="string"?price.id:null;
}
function billingStatusFromStripe(status:string):"active"|"past_due"{
 return status==="active"||status==="trialing"?"active":"past_due";
}
async function tenantForWebhook(orgId:string,eventId:string,bindings:Env):Promise<TenantContext>{
 const tierRow=await bindings.AUTH_DB.prepare("SELECT tier FROM gearstock_tenant_tiers WHERE org_id=?1").bind(orgId).first<{tier:string}>();
 return {orgId,userId:"system:stripe-webhook",role:"admin",tier:tierRow?.tier==="enterprise"?"enterprise":"shared",requestId:"stripe:"+eventId};
}
async function applyStripeEvent(tenant:TenantContext,event:StripeEvent,object:Record<string,unknown>):Promise<"processed"|"duplicate"|"stale">{
 const checkoutSubscriptionId=event.type==="checkout.session.completed"?stripeObjectId(object.subscription):null;
 const checkoutPeriodEnd=event.type==="checkout.session.completed"?await stripeSubscriptionPeriodEnd(checkoutSubscriptionId):null;
 return withTenantDatabase(tenant,async(client)=>{
  await client.query("INSERT INTO public.company_billing(org_id,plan_key,status) VALUES($1,'free','active') ON CONFLICT(org_id) DO NOTHING",[tenant.orgId]);
  const inserted=await client.query(
   "INSERT INTO public.stripe_webhook_events(event_id,org_id,event_created,received_at) VALUES($1,$2,$3,now()) ON CONFLICT(event_id) DO NOTHING RETURNING event_id",
   [event.id,tenant.orgId,event.created]
  );
  if(inserted.rowCount!==1)return "duplicate";
  const current=await client.query("SELECT last_stripe_event_created FROM public.company_billing WHERE org_id=$1 FOR UPDATE",[tenant.orgId]);
  const last=Number(current.rows[0]?.last_stripe_event_created??0);
  if(event.created<last)return "stale";
  if(event.type==="checkout.session.completed"){
   const sessionId=typeof object.id==="string"?object.id:"";
   const checkout=await client.query("SELECT plan_key,stripe_price_id FROM public.billing_checkout_sessions WHERE org_id=$1 AND session_id=$2 FOR UPDATE",[tenant.orgId,sessionId]);
   if(checkout.rowCount!==1)throw new Error("Signed Stripe checkout event does not match a session created for this company.");
   const planKey=String(checkout.rows[0].plan_key) as PlanKey;
   const customerId=stripeObjectId(object.customer);
   const subscriptionId=stripeObjectId(object.subscription);
   await client.query(
    "UPDATE public.company_billing SET plan_key=$2,status='active',stripe_customer_id=$3,stripe_subscription_id=$4,current_period_end=$5,last_stripe_event_created=$6,updated_at=now() WHERE org_id=$1",
    [tenant.orgId,planKey,customerId,subscriptionId,checkoutPeriodEnd,event.created]
   );
   await client.query("UPDATE public.billing_checkout_sessions SET status='completed',processed_at=now() WHERE org_id=$1 AND session_id=$2",[tenant.orgId,sessionId]);
  }else if(event.type==="customer.subscription.deleted"){
   await client.query(
    "UPDATE public.company_billing SET plan_key='free',status='active',stripe_subscription_id=NULL,current_period_end=NULL,last_stripe_event_created=$2,updated_at=now() WHERE org_id=$1",
    [tenant.orgId,event.created]
   );
  }else if(event.type==="customer.subscription.updated"){
   const priceId=stripeSubscriptionPriceId(object);
   const planKey=planKeyForStripePrice(priceId??undefined,stripeEnv.STRIPE_PRICE_PRO,stripeEnv.STRIPE_PRICE_TEAM);
   if(!planKey)throw new Error("Stripe subscription references an unconfigured test Price ID.");
   const status=billingStatusFromStripe(String(object.status??""));
   const periodEnd=typeof object.current_period_end==="number"?new Date(object.current_period_end*1000).toISOString():null;
   await client.query(
    "UPDATE public.company_billing SET plan_key=$2,status=$3,stripe_subscription_id=$4,current_period_end=$5,last_stripe_event_created=$6,updated_at=now() WHERE org_id=$1",
    [tenant.orgId,planKey,status,stripeObjectId(object.id),periodEnd,event.created]
   );
  }else if(event.type==="invoice.payment_failed"){
   await client.query("UPDATE public.company_billing SET status='past_due',last_stripe_event_created=$2,updated_at=now() WHERE org_id=$1",[tenant.orgId,event.created]);
  }else if(event.type==="invoice.payment_succeeded"){
   await client.query("UPDATE public.company_billing SET status='active',last_stripe_event_created=$2,updated_at=now() WHERE org_id=$1",[tenant.orgId,event.created]);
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
 const supported=new Set(["checkout.session.completed","customer.subscription.updated","customer.subscription.deleted","invoice.payment_failed","invoice.payment_succeeded"]);
 if(!supported.has(event.type))return Response.json({received:true,ignored:true});
 let orgId:string|null=null;
 let customerId:string|null=null;
 if(event.type==="checkout.session.completed"){
  const sessionId=typeof object.id==="string"?object.id:"";
  if(!sessionId)return Response.json({error:"Stripe checkout session ID is missing."},{status:400});
  orgId=await lookupBillingOrgByCheckoutSession(sessionId);
  customerId=stripeObjectId(object.customer);
 }else{
  customerId=stripeObjectId(object.customer);
  if(!customerId)return Response.json({error:"Stripe customer ID is missing."},{status:400});
  orgId=await lookupBillingOrgByCustomer(customerId);
 }
 if(!orgId)return Response.json({error:"The Stripe event is not linked to a GearStock checkout. Retry after the checkout mapping is available."},{status:503});
 try{
  const tenant=await tenantForWebhook(orgId,event.id,bindings);
  if(customerId)await recordBillingCustomerDirectory(customerId,orgId);
  const outcome=await applyStripeEvent(tenant,event,object);
  return Response.json({received:true,outcome});
 }catch(error){
  console.error("Stripe webhook processing failed",{eventId:event.id,eventType:event.type,errorType:error instanceof Error?error.name:"unknown"});
  return Response.json({error:"Stripe webhook processing failed; Stripe may retry this event."},{status:503});
 }
}
