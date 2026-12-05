import {env} from "cloudflare:workers";
import {getMcpAuthContext} from "agents/mcp/server";
import {
 acceptedContent,createRequestStateCodec,inputRequired,requireScopes,
 type CallToolResult,type InputRequiredResult,type McpServer,type ScopeChallengeHandler,type ServerContext
} from "@modelcontextprotocol/server";
import {z} from "zod";
import {tenantObjectName} from "./tenant";
import {withSpan} from "./observability";
import {checkPlanAndConsumeToolCall} from "./billing";
import type {TenantContext} from "./types";
import {buildAuditRecord,canExecuteWithRole,confirmationStateMatches,getActionPolicy,hashConfirmationArguments,markUntrustedBusinessFields,requiredScopeForTool,type ConfirmationStateLike} from "./security-utils";

interface ConfirmationState extends ConfirmationStateLike {}
interface ConfirmationInput {
 toolName:string;args:Record<string,unknown>;phrase:string;action:string;context:ServerContext;
 confirmationToken?:string;confirmed?:boolean;
}
export type ConfirmationGate={authorized:true}|{authorized:false;result:CallToolResult|InputRequiredResult};
export interface ActionSecurityService {
 verify:(state:string,context:ServerContext)=>Promise<ConfirmationState>;
 prepareActionConfirmation:(toolName:string,args:Record<string,unknown>,context:ServerContext)=>Promise<{confirmationToken:string;expiresAt:string;phrase:string;action:string}>;
 requireToolConfirmation:(input:ConfirmationInput)=>Promise<ConfirmationGate>;
 verifyFallbackConfirmation:(input:{toolName:string;args:Record<string,unknown>;context:ServerContext;confirmationToken?:string;confirmed?:boolean})=>Promise<boolean>;
}
const ADMIN_ONLY=new Set(["update_company_settings","invite_member","remove_member","add_policy_document","update_company_playbook","bulk_import_orders","approve_report","create_checkout_session"]);
const HAS_OWN_QUOTA=new Set(["create_order","add_to_draft","clear_order_draft","submit_order_draft","update_company_playbook"]);

function failure(message:string):CallToolResult {
 return {isError:true,content:[{type:"text",text:message}],structuredContent:{confirmed:false}};
}
function validState(value:unknown):value is ConfirmationState {
 if(typeof value!=="object"||value===null)return false;
 const state=value as Record<string,unknown>;
 return typeof state.confirmationId==="string"&&typeof state.orgId==="string"&&typeof state.userId==="string"&&
  typeof state.toolName==="string"&&typeof state.argsHash==="string"&&typeof state.expiresAt==="number";
}
async function storeAudit(input:{tenant:TenantContext;toolName:string;durationMs:number;outcome:"success"|"error"|"input_required"|"thrown";errorType?:string|null}):Promise<void>{
 const audit=buildAuditRecord({orgId:input.tenant.orgId,userId:input.tenant.userId,toolName:input.toolName,durationMs:input.durationMs,outcome:input.outcome,errorType:input.errorType});
 console.log({
  event:"gearstock.mcp_tool.completed",
  tool_name:audit.toolName,
  user_id:audit.userId,
  org_id:audit.orgId,
  duration_ms:audit.durationMs,
  outcome:audit.outcome,
  error_type:audit.errorType
 });
 try{
  await env.AUTH_DB.prepare("INSERT INTO gearstock_tool_audit (audit_id,org_id,user_id,tool_name,occurred_at,duration_ms,outcome,error_type) VALUES (?1,?2,?3,?4,?5,?6,?7,?8)")
   .bind(audit.auditId,audit.orgId,audit.userId,audit.toolName,audit.occurredAt,audit.durationMs,audit.outcome,audit.errorType).run();
 }catch(error){
  console.error("Tool audit write failed",{toolName:input.toolName,auditId:audit.auditId,errorType:error instanceof Error?error.name:"unknown"});
 }
}
export function createActionSecurity(tenant:TenantContext):ActionSecurityService {
 const codec=createRequestStateCodec<ConfirmationState>({
  key:(env as typeof env & {REQUEST_STATE_HMAC_SECRET:string}).REQUEST_STATE_HMAC_SECRET,ttlSeconds:300,
  bind:ctx=>[ctx.mcpReq.method,tenant.orgId,tenant.userId,ctx.http?.authInfo?.clientId??""].join("\u0000")
 });
 async function createPending(toolName:string,argsHash:string):Promise<ConfirmationState>{
  const now=Date.now(),expiresAt=now+300000;
  const state:ConfirmationState={confirmationId:crypto.randomUUID(),orgId:tenant.orgId,userId:tenant.userId,toolName,argsHash,expiresAt};
  const cutoff=new Date(now-86400000).toISOString();
  await env.AUTH_DB.prepare("DELETE FROM gearstock_action_confirmations WHERE expires_at < ?1 OR (consumed_at IS NOT NULL AND consumed_at < ?2)").bind(cutoff,cutoff).run();
  await env.AUTH_DB.prepare("INSERT INTO gearstock_action_confirmations (confirmation_id,org_id,user_id,tool_name,args_hash,created_at,expires_at) VALUES (?1,?2,?3,?4,?5,?6,?7)")
   .bind(state.confirmationId,state.orgId,state.userId,state.toolName,state.argsHash,new Date(now).toISOString(),new Date(expiresAt).toISOString()).run();
  return state;
 }
 async function consume(state:ConfirmationState):Promise<boolean>{
  const now=new Date().toISOString();
  const result=await env.AUTH_DB.prepare("UPDATE gearstock_action_confirmations SET consumed_at=?6 WHERE confirmation_id=?1 AND org_id=?2 AND user_id=?3 AND tool_name=?4 AND args_hash=?5 AND consumed_at IS NULL AND expires_at>?6")
   .bind(state.confirmationId,tenant.orgId,tenant.userId,state.toolName,state.argsHash,now).run();
  return (result.meta.changes??0)===1;
 }
 async function prepareActionConfirmation(toolName:string,args:Record<string,unknown>,context:ServerContext){
  const policy=getActionPolicy(toolName);
  if(!policy)throw new Error("This tool does not support prepared confirmations.");
  const state=await createPending(toolName,await hashConfirmationArguments(args));
  return {confirmationToken:await codec.mint(state,context),expiresAt:new Date(state.expiresAt).toISOString(),phrase:policy.phrase,action:policy.action};
 }
 async function requireToolConfirmation(input:ConfirmationInput):Promise<ConfirmationGate>{
  const argsHash=await hashConfirmationArguments(input.args);
  let state:ConfirmationState|undefined,fallback=false;
  try{
   const requestState=input.context.mcpReq.requestState<ConfirmationState>();
   if(input.confirmationToken){
    if(requestState!==undefined)return {authorized:false,result:failure("Send either the sealed requestState retry or a fallback confirmation token, not both.")};
    state=await codec.verify(input.confirmationToken,input.context);fallback=true;
   }else if(requestState!==undefined){
    if(!validState(requestState))return {authorized:false,result:failure("The sealed confirmation state is invalid.")};
    state=requestState;
   }
  }catch{
   return {authorized:false,result:failure("The confirmation is invalid, expired or bound to another user or company.")};
  }
  if(!state){
   const pending=await createPending(input.toolName,argsHash);
   const schema=z.object({confirmation:z.literal(input.phrase)});
   const sealed=await codec.mint(pending,input.context);
   return {authorized:false,result:inputRequired({inputRequests:{confirm:inputRequired.elicit({
    message:input.action+" Type exactly: "+input.phrase,requestedSchema:schema
   })},requestState:sealed})};
  }
  if(!confirmationStateMatches(state,{orgId:tenant.orgId,userId:tenant.userId,toolName:input.toolName,argsHash,nowMs:Date.now()})){
   return {authorized:false,result:failure("The confirmation does not match this user, company, tool or exact arguments.")};
  }
  let accepted=false;
  if(fallback)accepted=input.confirmed===true;
  else{
   const schema=z.object({confirmation:z.literal(input.phrase)});
   accepted=acceptedContent(input.context.mcpReq.inputResponses,"confirm",schema)?.confirmation===input.phrase;
  }
  if(!await consume(state))return {authorized:false,result:failure("This confirmation has already been used or has expired.")};
  if(!accepted)return {authorized:false,result:failure("The action was not confirmed. No changes were made.")};
  return {authorized:true};
 }
 async function verifyFallbackConfirmation(input:{toolName:string;args:Record<string,unknown>;context:ServerContext;confirmationToken?:string;confirmed?:boolean}):Promise<boolean>{
  if(!input.confirmationToken||input.confirmed!==true)return false;
  try{
   const state=await codec.verify(input.confirmationToken,input.context);
   if(!validState(state))return false;
   const hash=await hashConfirmationArguments(input.args);
   if(!confirmationStateMatches(state,{orgId:tenant.orgId,userId:tenant.userId,toolName:input.toolName,argsHash:hash,nowMs:Date.now()}))return false;
   return consume(state);
  }catch{return false;}
 }
 return {verify:codec.verify,prepareActionConfirmation,requireToolConfirmation,verifyFallbackConfirmation};
}

type ToolConfig={annotations?:{readOnlyHint?:boolean;[key:string]:unknown};inputSchema?:unknown;scopeChallenge?:ScopeChallengeHandler;[key:string]:unknown};
type Callback=(...args:unknown[])=>unknown|Promise<unknown>;
type Registrar=(name:string,config:ToolConfig,callback:Callback)=>unknown;
export function installToolSecurity(server:McpServer,tenant:TenantContext,security:ActionSecurityService):void {
 const mutable=server as unknown as {registerTool:Registrar};
 const original=mutable.registerTool.bind(server);
 mutable.registerTool=(name,config,callback)=>{
  const readOnly=config.annotations?.readOnlyHint===true;
  const required=requireScopes(requiredScopeForTool(readOnly));
  const custom=config.scopeChallenge;
  const nextConfig:ToolConfig={...config,scopeChallenge:async(ctx)=>(await required(ctx))??(custom?await custom(ctx):undefined)};
  if(getActionPolicy(name)){
   const schema=config.inputSchema as {extend?:(shape:Record<string,unknown>)=>unknown}|undefined;
   if(typeof schema?.extend!=="function")throw new Error("Protected tool "+name+" must use a Zod object input schema.");
   nextConfig.inputSchema=schema.extend({
    confirmationToken:z.string().min(20).max(4096).optional().describe("Fallback only: one-time token from prepare_action_confirmation."),
    confirmed:z.boolean().optional().describe("Fallback only: true after the user explicitly confirms.")
   });
  }
  const wrapped:Callback=async(...rawArgs)=>{
   const started=Date.now();let outcome:"success"|"error"|"input_required"|"thrown"="success",errorType:string|null=null;
   const context=(rawArgs.length>1?rawArgs[1]:rawArgs[0]) as ServerContext|undefined;
   try{
    if(!context?.mcpReq||typeof context.mcpReq.method!=="string"){outcome="error";return failure("Missing authenticated MCP request context.");}
    const member=await env.AUTH_DB.prepare('SELECT role FROM member WHERE "organizationId"=?1 AND "userId"=?2 LIMIT 1')
     .bind(tenant.orgId,tenant.userId).first<{role:string}>();
    if(!member){outcome="error";return failure("You are no longer a member of the selected GearStock company.");}
    const role=member.role==="owner"||member.role==="admin"?member.role:"member";
    tenant.role=role;
    const props=getMcpAuthContext()?.props as TenantContext|undefined;
    if(props)props.role=role;
    if(!canExecuteWithRole(role,ADMIN_ONLY.has(name))){outcome="error";return failure("FORBIDDEN: your current company role cannot perform this action.");}
    const planGate=await checkPlanAndConsumeToolCall(tenant,name);
    if(!planGate.allowed){outcome="error";return failure(planGate.message);}
    if(!readOnly&&!HAS_OWN_QUOTA.has(name)){
     const id=tenantObjectName(tenant)+"-user-"+tenant.userId;
     const stub=env.USER_STATE.get(env.USER_STATE.idFromName(id));
     const response=await stub.fetch("https://user-state/rate-limit",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({max:12,windowMs:60000})});
     const quota=await response.json().catch(()=>({})) as {allowed?:boolean;retryAfterSeconds?:number};
     if(response.status===429||quota.allowed===false){outcome="error";return failure("RATE_LIMITED: retry in "+(quota.retryAfterSeconds??60)+" seconds.");}
     if(!response.ok||quota.allowed!==true){outcome="error";return failure("The write rate limit could not be verified. No action was taken.");}
    }
    const callbackArgs=[...rawArgs];
    const input=(typeof rawArgs[0]==="object"&&rawArgs[0]!==null?rawArgs[0]:{}) as Record<string,unknown>;
    if(getActionPolicy(name)){
     const policy=getActionPolicy(name);
     if(!policy){outcome="error";return failure("This action does not have a confirmation policy.");}
     const actionArgs={...input};delete actionArgs.confirmationToken;delete actionArgs.confirmed;
     const gate=await security.requireToolConfirmation({toolName:name,args:actionArgs,phrase:policy.phrase,action:policy.action,context,
      confirmationToken:typeof input.confirmationToken==="string"?input.confirmationToken:undefined,confirmed:input.confirmed===true});
     if(!gate.authorized){
      outcome=("resultType" in gate.result&&gate.result.resultType==="input_required")?"input_required":"error";
      return gate.result;
     }
     callbackArgs[0]=actionArgs;
    }
    const result=await withSpan("mcp.tool",{
     "mcp.tool.name":name,
     "gearstock.company_id":tenant.orgId,
     "enduser.id":tenant.userId,
     "gearstock.role":tenant.role
    },()=>callback(...callbackArgs));
    if(typeof result==="object"&&result!==null&&"resultType" in result&&result.resultType==="input_required")outcome="input_required";
    else if(typeof result==="object"&&result!==null&&"isError" in result&&result.isError===true)outcome="error";
    return markUntrustedBusinessFields(result);
   }catch(error){outcome="thrown";errorType=error instanceof Error?error.name:"unknown";throw error;}
   finally{await storeAudit({tenant,toolName:name,durationMs:Date.now()-started,outcome,errorType});}
  };
  return original(name,nextConfig,wrapped);
 };
}
