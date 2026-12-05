import {DurableObject} from "cloudflare:workers";
import type {Env} from "./types";

export interface DraftLine {productId:string;quantity:number;}
export interface OrderDraft {
 draftId:string;
 customerId:string;
 items:DraftLine[];
 createdAt:string;
 updatedAt:string;
 expiresAt:number;
}
interface RateWindow {startedAt:number;count:number;}

function json(data:unknown,status=200):Response{
 return Response.json(data,{status,headers:{"cache-control":"no-store"}});
}
async function readJson<T>(request:Request):Promise<T>{
 const value:unknown=await request.json();
 if(typeof value!=="object"||value===null)throw new Error("Expected a JSON object.");
 return value as T;
}

export class UserState extends DurableObject<Env>{
 async fetch(request:Request):Promise<Response>{
  if(request.method!=="POST")return json({error:"Method not allowed."},405);
  const url=new URL(request.url);
  try{
   if(url.pathname==="/rate-limit")return this.rateLimit(await readJson<{max?:number;windowMs?:number}>(request));
   if(url.pathname==="/draft/get")return this.getDraft();
   if(url.pathname==="/draft/add")return this.addLine(await readJson<{customerId:string;productId:string;quantity:number}>(request));
   if(url.pathname==="/draft/clear")return this.clearDraft();
   if(url.pathname==="/draft/complete")return this.completeDraft(await readJson<{draftId:string}>(request));
   return json({error:"Unknown user-state operation."},404);
  }catch(error){
   return json({error:error instanceof Error?error.message:"Unknown durable state error."},400);
  }
 }

 private async rateLimit(input:{max?:number;windowMs?:number}):Promise<Response>{
  const max=Math.max(1,Math.min(100,input.max??12));
  const windowMs=Math.max(1000,Math.min(3600000,input.windowMs??60000));
  const now=Date.now();
  const result=await this.ctx.storage.transaction(async(tx)=>{
   const stored=await tx.get<RateWindow>("write-rate-window");
   const active=stored&&now-stored.startedAt<windowMs?stored:{startedAt:now,count:0};
   if(active.count>=max){
    return {allowed:false,retryAfterSeconds:Math.max(1,Math.ceil((active.startedAt+windowMs-now)/1000))};
   }
   const next={startedAt:active.startedAt,count:active.count+1};
   await tx.put("write-rate-window",next);
   return {allowed:true,retryAfterSeconds:0};
  });
  return json(result,result.allowed?200:429);
 }

 private async getDraft():Promise<Response>{
  const draft=await this.ctx.storage.get<OrderDraft>("order-draft");
  if(!draft)return json({draft:null});
  if(draft.expiresAt<=Date.now()){
   await this.ctx.storage.delete("order-draft");
   return json({draft:null});
  }
  return json({draft});
 }

 private async addLine(input:{customerId:string;productId:string;quantity:number}):Promise<Response>{
  if(!input.customerId||input.customerId.length>80||!input.productId||input.productId.length>80||
    !Number.isInteger(input.quantity)||input.quantity<1||input.quantity>999){
   return json({error:"Invalid customer, product or quantity."},400);
  }
  const now=Date.now();
  const existing=await this.ctx.storage.get<OrderDraft>("order-draft");
  if(existing&&existing.expiresAt>now&&existing.customerId!==input.customerId){
   return json({error:"The current draft belongs to a different customer. Clear it before changing customer."},409);
  }
  const draft:OrderDraft=existing&&existing.expiresAt>now?existing:{
   draftId:crypto.randomUUID(),
   customerId:input.customerId,
   items:[],
   createdAt:new Date(now).toISOString(),
   updatedAt:new Date(now).toISOString(),
   expiresAt:now+24*60*60*1000
  };
  const line=draft.items.find(item=>item.productId===input.productId);
  if(line)line.quantity=Math.min(999,line.quantity+input.quantity);
  else draft.items.push({productId:input.productId,quantity:input.quantity});
  draft.updatedAt=new Date(now).toISOString();
  draft.expiresAt=now+24*60*60*1000;
  await this.ctx.storage.put("order-draft",draft);
  await this.ctx.storage.setAlarm(draft.expiresAt);
  return json({draft});
 }

 private async clearDraft():Promise<Response>{
  await this.ctx.storage.delete("order-draft");
  await this.ctx.storage.deleteAlarm();
  return json({cleared:true});
 }

 private async completeDraft(input:{draftId:string}):Promise<Response>{
  const draft=await this.ctx.storage.get<OrderDraft>("order-draft");
  if(!draft)return json({cleared:false});
  if(draft.draftId!==input.draftId)return json({error:"Draft ID no longer matches the active draft."},409);
  await this.ctx.storage.delete("order-draft");
  await this.ctx.storage.deleteAlarm();
  return json({cleared:true});
 }

 async alarm():Promise<void>{
  const draft=await this.ctx.storage.get<OrderDraft>("order-draft");
  if(draft&&draft.expiresAt<=Date.now())await this.ctx.storage.delete("order-draft");
  else if(draft)await this.ctx.storage.setAlarm(draft.expiresAt);
 }
}