import {DurableObject} from "cloudflare:workers";
import type {Env} from "./types";

export interface UsageState {month:string;used:number;requestIds:string[];}
export interface UsageDecision {
 nextState?:UsageState;
 result:{allowed:boolean;duplicate?:boolean;reason?:string;month:string;used:number;limit:number;remaining:number};
}
export function consumeUsageState(stored:UsageState|undefined,input:{month:string;limit:number;requestId:string}):UsageDecision{
 if(stored&&stored.month>input.month){
  return {result:{allowed:false,reason:"stale_month",month:stored.month,used:stored.used,limit:input.limit,remaining:Math.max(0,input.limit-stored.used)}};
 }
 const state:UsageState=stored?.month===input.month
  ?{...stored,requestIds:Array.isArray(stored.requestIds)?stored.requestIds:[]}
  :{month:input.month,used:0,requestIds:[]};
 if(state.requestIds.includes(input.requestId)){
  return {result:{allowed:true,duplicate:true,month:input.month,used:state.used,limit:input.limit,remaining:Math.max(0,input.limit-state.used)}};
 }
 if(state.used>=input.limit){
  return {result:{allowed:false,reason:"monthly_limit_reached",month:input.month,used:state.used,limit:input.limit,remaining:0}};
 }
 const nextState:UsageState={month:input.month,used:state.used+1,requestIds:[...state.requestIds.slice(-255),input.requestId]};
 return {nextState,result:{allowed:true,duplicate:false,month:input.month,used:nextState.used,limit:input.limit,remaining:Math.max(0,input.limit-nextState.used)}};
}
interface UsageInput {month?:unknown;limit?:unknown;requestId?:unknown;}

export function parseUsageInput(value:unknown):{month:string;limit:number;requestId?:string}|null{
 if(typeof value!=="object"||value===null)return null;
 const input=value as UsageInput;
 if(typeof input.month!=="string"||!/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(input.month))return null;
 if(!Number.isInteger(input.limit)||Number(input.limit)<1||Number(input.limit)>1_000_000)return null;
 if(input.requestId!==undefined&&(typeof input.requestId!=="string"||input.requestId.length<1||input.requestId.length>200))return null;
 return {month:input.month,limit:Number(input.limit),requestId:typeof input.requestId==="string"?input.requestId:undefined};
}
function json(data:unknown,status=200):Response{
 return Response.json(data,{status,headers:{"cache-control":"no-store"}});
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
  }catch{
   return json({error:"Invalid usage-meter request."},400);
  }
 }
 private async read(input:{month:string;limit:number}):Promise<Response>{
  const stored=await this.ctx.storage.get<UsageState>("usage-state");
  const state=stored?.month===input.month?stored:{month:input.month,used:0,requestIds:[]};
  return json({month:input.month,used:state.used,limit:input.limit,remaining:Math.max(0,input.limit-state.used)});
 }
 private async consume(input:{month:string;limit:number;requestId?:string}):Promise<Response>{
  const decision=await this.ctx.storage.transaction(async(tx)=>{
   const stored=await tx.get<UsageState>("usage-state");
   const result=consumeUsageState(stored,{month:input.month,limit:input.limit,requestId:input.requestId!});
   if(result.nextState)await tx.put("usage-state",result.nextState);
   return result.result;
  });
  return json(decision,decision.allowed?200:429);
 }
}
