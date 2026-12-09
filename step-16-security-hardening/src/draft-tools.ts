import {env} from "cloudflare:workers";
import {McpServer} from "@modelcontextprotocol/server";
import {getMcpAuthContext} from "agents/mcp/server";
import {z} from "zod";
import {withTenantDatabase} from "./db";
import {tenantObjectName} from "./tenant";
import type {TenantContext} from "./types";

interface DraftLine {productId:string;quantity:number;}
interface OrderDraft {
 draftId:string;customerId:string;items:DraftLine[];
 createdAt:string;updatedAt:string;expiresAt:number;
}
function currentUser():TenantContext{
 const value=getMcpAuthContext()?.props as TenantContext|undefined;
 if(!value?.userId||!value.orgId)throw new Error("Missing verified GearStock identity.");
 return value;
}
function stateStub(user:TenantContext){
 const name=tenantObjectName(user)+"-user-"+user.userId;
 return env.USER_STATE.get(env.USER_STATE.idFromName(name));
}
async function readResponse<T>(response:Response):Promise<T>{
 const data=await response.json().catch(()=>({})) as {error?:string};
 if(!response.ok)throw new Error(data.error??"Durable state request failed with HTTP "+response.status);
 return data as T;
}
export async function checkWriteQuota(user:TenantContext):Promise<{allowed:boolean;retryAfterSeconds:number}>{
 const stub=stateStub(user);
 const response=await stub.fetch("https://user-state/rate-limit",{
  method:"POST",headers:{"content-type":"application/json"},
  body:JSON.stringify({max:12,windowMs:60000})
 });
 const value=await response.json().catch(()=>({})) as {allowed?:boolean;retryAfterSeconds?:number;error?:string};
 if(response.status!==200&&response.status!==429)throw new Error(value.error??"Could not verify the write rate limit.");
 return {allowed:value.allowed===true,retryAfterSeconds:value.retryAfterSeconds??60};
}
async function fetchDraft(user:TenantContext):Promise<OrderDraft|null>{
 const response=await stateStub(user).fetch("https://user-state/draft/get",{method:"POST"});
 const data=await readResponse<{draft:OrderDraft|null}>(response);
 return data.draft;
}
function fail(message:string,data:Record<string,unknown>){
 return {isError:true,content:[{type:"text" as const,text:message}],structuredContent:data};
}
export function registerDraftTools(server:McpServer):void{
 server.registerTool("add_to_draft",{
  title:"Add a line to my order draft",
  description:"Add a customer and part line to your private order draft. Drafts are isolated by both your signed-in user and selected company, expire after 24 hours, and are not visible to teammates.",
  inputSchema:z.object({customerId:z.string().min(1).max(80),productId:z.string().min(1).max(80),quantity:z.number().int().min(1).max(999)}),
  outputSchema:z.object({draft:z.object({draftId:z.string(),customerId:z.string(),items:z.array(z.object({productId:z.string(),quantity:z.number()})),expiresAt:z.number()})}),
  annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:false}
 },async(input)=>{
  const user=currentUser();
  const quota=await checkWriteQuota(user);
  if(!quota.allowed)return fail("RATE_LIMITED: retry in "+quota.retryAfterSeconds+" seconds.",{draft:null});
  try{
   const found=await withTenantDatabase(user,async(client)=>{
    const customer=await client.query("SELECT 1 FROM customers WHERE org_id=$1 AND customer_id=$2",[user.orgId,input.customerId]);
    const product=await client.query("SELECT 1 FROM products WHERE org_id=$1 AND product_id=$2",[user.orgId,input.productId]);
    return customer.rowCount===1&&product.rowCount===1;
   });
   if(!found)return fail("Customer or product was not found in the selected company's catalogue.",{draft:null});
   const response=await stateStub(user).fetch("https://user-state/draft/add",{
    method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(input)
   });
   const data=await readResponse<{draft:OrderDraft}>(response);
   return {content:[{type:"text",text:"Added "+input.quantity+" unit(s) of "+input.productId+" to your private draft."}],structuredContent:{draft:data.draft}};
  }catch(error){return fail("Could not update your draft: "+(error instanceof Error?error.message:"unknown state error"),{draft:null});}
 });

 server.registerTool("view_order_draft",{
  title:"View my order draft",
  description:"Show the current private draft for the signed-in user and selected company. The draft is temporary and expires after 24 hours.",
  inputSchema:z.object({}),
  outputSchema:z.object({draft:z.object({draftId:z.string(),customerId:z.string(),items:z.array(z.object({productId:z.string(),quantity:z.number()})),expiresAt:z.number()}).nullable()}),
  annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}
 },async()=>{
  try{
   const draft=await fetchDraft(currentUser());
   return {content:[{type:"text",text:draft?"Your draft contains "+draft.items.length+" product line(s).":"You do not have an active draft."}],structuredContent:{draft}};
  }catch(error){return fail("Could not load your draft: "+(error instanceof Error?error.message:"unknown state error"),{draft:null});}
 });

 server.registerTool("clear_order_draft",{
  title:"Clear my order draft",
  description:"Delete the private draft for your selected company. Use only when the user asks to discard the draft.",
  inputSchema:z.object({}),
  outputSchema:z.object({cleared:z.boolean()}),
  annotations:{readOnlyHint:false,destructiveHint:true,idempotentHint:true,openWorldHint:false}
 },async(input)=>{
  if((input as Record<string,unknown>).__securityConfirmationAuthorized!==true)
   return fail("Confirmation required. No draft was cleared.",{cleared:false});
  const user=currentUser();
  const quota=await checkWriteQuota(user);
  if(!quota.allowed)return fail("RATE_LIMITED: retry in "+quota.retryAfterSeconds+" seconds.",{cleared:false});
  try{
   const response=await stateStub(user).fetch("https://user-state/draft/clear",{method:"POST"});
   await readResponse(response);
   return {content:[{type:"text",text:"Cleared your private order draft."}],structuredContent:{cleared:true}};
  }catch(error){return fail("Could not clear your draft: "+(error instanceof Error?error.message:"unknown state error"),{cleared:false});}
 });

 server.registerTool("submit_order_draft",{
  title:"Submit my order draft",
  description:"Create the sales order represented by your current draft, using the selected company's current catalogue prices. Only use after the user has explicitly confirmed the customer, products and quantities. Submission is idempotent so retries do not create a duplicate order.",
  inputSchema:z.object({confirm:z.literal(true)}),
  outputSchema:z.object({orderId:z.string(),draftId:z.string(),status:z.string()}),
  annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:false}
 },async()=>{
  const user=currentUser();
  const quota=await checkWriteQuota(user);
  if(!quota.allowed)return fail("RATE_LIMITED: retry in "+quota.retryAfterSeconds+" seconds.",{orderId:"",draftId:"",status:"rate_limited"});
  try{
   const draft=await fetchDraft(user);
   if(!draft||draft.items.length===0)return fail("There is no active order draft to submit.",{orderId:"",draftId:"",status:"empty"});
   const order=await withTenantDatabase(user,async(client)=>{
    const prior=await client.query("SELECT order_id,status FROM orders WHERE org_id=$1 AND draft_id=$2",[user.orgId,draft.draftId]);
    if(prior.rowCount)return {orderId:String(prior.rows[0].order_id),status:String(prior.rows[0].status)};
    const productIds=[...new Set(draft.items.map(line=>line.productId))];
    const products=await client.query("SELECT product_id,catalog_price FROM products WHERE org_id=$1 AND product_id=ANY($2::text[])",[user.orgId,productIds]);
    if(products.rowCount!==productIds.length)throw new Error("A draft product is no longer in the selected company's catalogue.");
    const customer=await client.query("SELECT 1 FROM customers WHERE org_id=$1 AND customer_id=$2",[user.orgId,draft.customerId]);
    if(customer.rowCount!==1)throw new Error("The draft customer is no longer in the selected company's catalogue.");
    const prices=new Map(products.rows.map(row=>[String(row.product_id),String(row.catalog_price)]));
    const orderId=crypto.randomUUID();
    await client.query("INSERT INTO orders(org_id,order_id,customer_id,order_date,status,draft_id) VALUES($1,$2,$3,$4,'open',$5)",[
     user.orgId,orderId,draft.customerId,new Date().toISOString().slice(0,10),draft.draftId
    ]);
    for(let index=0;index<draft.items.length;index+=1){
     const line=draft.items[index];const price=prices.get(line.productId);
     if(price===undefined)throw new Error("Could not resolve a catalogue price.");
     await client.query("INSERT INTO order_items(org_id,order_id,line_no,product_id,quantity,unit_price) VALUES($1,$2,$3,$4,$5,$6)",[
      user.orgId,orderId,index+1,line.productId,line.quantity,price
     ]);
    }
    return {orderId,status:"open"};
   });
   const response=await stateStub(user).fetch("https://user-state/draft/complete",{
    method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({draftId:draft.draftId})
   });
   await readResponse(response);
   return {content:[{type:"text",text:"Submitted your draft as order "+order.orderId+"."}],structuredContent:{orderId:order.orderId,draftId:draft.draftId,status:order.status}};
  }catch(error){
   return fail("Order draft was not submitted: "+(error instanceof Error?error.message:"database error"),{orderId:"",draftId:"",status:"not_submitted"});
  }
 });
}
