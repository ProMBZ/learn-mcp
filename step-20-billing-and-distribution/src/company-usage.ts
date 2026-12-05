import {DurableObject} from "cloudflare:workers";
import type {Env} from "./types";

interface UsageState {month:string;used:number;requestIds:string[];}
interface UsageInput {month?:unknown;limit?:unknown;requestId?:unknown;}

function json(data:unknown,status=200):Response{
 return Response.json(data,{status,headers:{"cache-control":"no-store"}});
}
function parseUsageInput(value:unknown):{month:string;limit:number;requestId?:string}|null{
 if(typeof value!=="object"||value===null)return null;
 const input=value as UsageInput;
 if(typeof input.month!=="string"||!/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(input.month))return null;
 if(!Number.isInteger(input.limit)||Number(input.limit)<1||Number(input.limit)>1_000_000)return null;
 if(input.requestId!==undefined&&(typeof input.requestId!=="string"||input.requestId.length<1||input.requestId.length>200))return null;
 return {month:input.month,limit:Number(input.limit),requestId:typeof input.requestId==="string"?input.requestId:undefined};
}
export class CompanyUsage extends DurableObject<Env>{
 async fetch(request:Request):Promise<Response>{
  if(request.method!=="POST")return json({error:"Method not allowed."},405);
  const path=new URL(request.url).pathname;
  if(path!=="/consume"&&path!=="/usage")return json({error:"Unknown company-usage operation."},404);
  try{
   const input=parseUsageInput(await request.json());
   if(!input)return json({error:"Invalid usage-meter request."},400);
   if(path==="/consume"){
    if(!input.requestId)return json({error:"A request ID is required for consumption."},400);
    return this.consume(input);
   }
   return this.read(input);
  }catch(error){
   return json({error:error instanceof Error?error.message:"Usage meter error."},400);
  }
 }
 private async read(input:{month:string;limit:number}):Promise<Response>{
  const stored=await this.ctx.storage.get<UsageState>("usage-state");
  const state=stored?.month===input.month?stored:{month:input.month,used:0,requestIds:[]};
  return json({month:input.month,used:state.used,limit:input.limit,remaining:Math.max(0,input.limit-state.used)});
 }
 private async consume(input:{month:string;limit:number;requestId?:string}):Promise<Response>{
  const nowMonth=input.month;
  const result=await this.ctx.storage.transaction(async(tx)=>{
   const stored=await tx.get<UsageState>("usage-state");
   if(stored&&stored.month>nowMonth){
    return {allowed:false,reason:"stale_month",month:stored.month,used:stored.used,limit:input.limit,remaining:Math.max(0,input.limit-stored.used)};
   }
   const state:UsageState=stored?.month===nowMonth?stored:{month:nowMonth,used:0,requestIds:[]};
   if(state.requestIds.includes(input.requestId!)){
    return {allowed:true,duplicate:true,month:nowMonth,used:state.used,limit:input.limit,remaining:Math.max(0,input.limit-state.used)};
   }
   if(state.used>=input.limit){
    return {allowed:false,reason:"monthly_limit_reached",month:nowMonth,used:state.used,limit:input.limit,remaining:0};
   }
   const next:UsageState={
    month:nowMonth,
    used:state.used+1,
    requestIds:[...state.requestIds.slice(-255),input.requestId!]
   };
   await tx.put("usage-state",next);
   return {allowed:true,duplicate:false,month:nowMonth,used:next.used,limit:input.limit,remaining:Math.max(0,input.limit-next.used)};
  });
  return json(result,result.allowed?200:429);
 }
}
