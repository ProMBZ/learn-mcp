import {requireMcpAuth} from "@better-auth/mcp";
import {verifyOAuthQueryParams} from "@better-auth/oauth-provider";
import {createMcpHandler} from "agents/mcp/server";
import {createAuth} from "./auth";
import {billingResultPage,consentPage,errorPage,organizationPickerPage,signInPage} from "./pages";
import {createServer} from "./server";
import {withSpan} from "./observability";
import {tokenClaimsMatchResource} from "./security-utils";
export {UserState} from "./user-state";
export {SalesReportWorkflow} from "./sales-report-workflow";
export {CompanyEvents} from "./company-events";
export {CompanyUsage} from "./company-usage";
import {ORG_CLAIM,type Env,type TenantContext,type OrderImportMessage,type EventDispatchMessage} from "./types";
import {consumeOrderImportBatch,consumeOrderImportDeadLetterBatch} from "./order-import-queue";
import {consumeEventDispatchBatch,consumeEventDeadLetterBatch,publishPendingEvents} from "./outbox";
import {handleStripeWebhook} from "./billing";

function signedOAuthQuery(url:URL):string{
 const names=new Set(url.searchParams.getAll("ba_param"));
 return new URLSearchParams([...url.searchParams].filter(([key])=>key==="sig"||key==="ba_param"||names.has(key))).toString();
}
async function consent(request:Request,auth:ReturnType<typeof createAuth>):Promise<Response>{
 const query=signedOAuthQuery(new URL(request.url));
 const context=await auth.$context;
 const verified = await verifyOAuthQueryParams(query, context.secret);
if (!verified) return errorPage("The signed OAuth request is invalid or expired.");
const verifiedParams = new URLSearchParams(query);
 const clientId=verifiedParams.get("client_id");
 if(!clientId)return errorPage("The OAuth request has no client identifier.");
 try{
  const client=await auth.api.getOAuthClientPublic({query:{client_id:clientId},headers:request.headers});
  const redirectUri=verifiedParams.get("redirect_uri")??"";
  let clientHost=clientId;let redirectHost=redirectUri;
  try{clientHost=new URL(clientId).host;}catch{}
  try{redirectHost=new URL(redirectUri).host||redirectUri;}catch{}
  return consentPage(client.client_name||"Unverified MCP client",clientHost,redirectHost,verifiedParams.get("scope")??"",query);
 }catch{return errorPage("The client could not be verified for this authorization request.",403);}
}
async function organizationPicker(request:Request,auth:ReturnType<typeof createAuth>):Promise<Response>{
 const query=signedOAuthQuery(new URL(request.url));
 const list=await auth.api.listOrganizations({headers:request.headers});
 if(!list.length)return errorPage("Your account has no GearStock company.",403);
 return organizationPickerPage(list.map((o)=>({id:o.id,name:o.name})),query);
}
async function acceptInvitation(request:Request,env:Env,auth:ReturnType<typeof createAuth>):Promise<Response>{
 const url=new URL(request.url);
 const token=url.searchParams.get("token")??"";
 if(request.method==="GET"){
  if(!/^[a-f0-9]{64}$/.test(token))return errorPage("This invitation link is invalid.",400);
  const html="<h1>Accept GearStock invitation</h1><p>Sign in to the account whose verified email received this invitation, then accept.</p><button id='accept'>Accept invitation</button><p id='error'></p><script>const token="+JSON.stringify(token)+";document.getElementById('accept').onclick=async()=>{try{const r=await fetch('/invite/accept?token='+encodeURIComponent(token),{method:'POST',credentials:'include',headers:{'content-type':'application/json','origin':location.origin},body:JSON.stringify({})});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'Could not accept invitation.');document.body.innerHTML='<h1>Invitation accepted</h1><p>You can now reconnect GearStock and choose this company.</p>';}catch(e){document.getElementById('error').textContent=e.message;}};</script>";
  return new Response(html,{headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-store","referrer-policy":"no-referrer"}});
 }
 if(request.method!=="POST")return new Response("Method not allowed",{status:405});
 const origin=request.headers.get("origin");
 if(!origin||new URL(origin).origin!==url.origin)return Response.json({error:"Cross-origin invitation acceptance is not allowed."},{status:403});
 const session=await auth.api.getSession({headers:request.headers});
 if(!session?.user||!session.user.emailVerified)return Response.json({error:"Sign in with an account whose email is verified before accepting this invitation."},{status:401});
 if(!/^[a-f0-9]{64}$/.test(token))return Response.json({error:"This invitation link is invalid."},{status:400});
 const hash=await hashToken(token);
 const now=new Date().toISOString();
 const memberId=crypto.randomUUID();
 try{
  const insert=env.AUTH_DB.prepare(
   'INSERT OR IGNORE INTO member(id,"userId","organizationId",role,"createdAt") SELECT ?1,?2,org_id,role,?5 FROM gearstock_invitations WHERE token_hash=?3 AND lower(email)=lower(?4) AND accepted_at IS NULL AND expires_at>?5 AND NOT EXISTS (SELECT 1 FROM member WHERE "organizationId"=gearstock_invitations.org_id AND "userId"=?2)'
  ).bind(memberId,session.user.id,hash,session.user.email,now);
  const mark=env.AUTH_DB.prepare(
   "UPDATE gearstock_invitations SET accepted_at=?2 WHERE token_hash=?1 AND accepted_at IS NULL AND expires_at>?2 AND EXISTS (SELECT 1 FROM member WHERE id=?3)"
  ).bind(hash,now,memberId);
  const results=await env.AUTH_DB.batch([insert,mark]);
  if((results[0]?.meta.changes??0)!==1)return Response.json({error:"The invitation is expired, already used, or does not match your verified email address."},{status:400});
  return Response.json({accepted:true});
 }catch(error){
  console.error("Invitation acceptance failed:",error instanceof Error?error.name:"unknown error");
  return Response.json({error:"Could not accept this invitation."},{status:500});
 }
}
async function handleMcp(request:Request,env:Env,ctx:ExecutionContext,auth:ReturnType<typeof createAuth>):Promise<Response>{
 const authContext=await auth.$context;
 const expectedIssuer=authContext.baseURL;
 if(!expectedIssuer)return Response.json({error:"The authorization server issuer is not configured."},{status:500});
 const handler=requireMcpAuth(auth,async(incoming,claims)=>{
  if(!tokenClaimsMatchResource(claims,expectedIssuer,env.MCP_RESOURCE,Math.floor(Date.now()/1000))){
   return Response.json({error:"Access token issuer, audience or expiry is not valid for this GearStock MCP server."},{status:401});
  }
  const userId=typeof claims.sub==="string"?claims.sub:"";
  const orgClaim=claims[ORG_CLAIM];
  const orgId=typeof orgClaim==="string"?orgClaim:"";
  if(!userId||!orgId)return Response.json({error:"Access token is missing its verified user or company claim."},{status:403});
  const member=await env.AUTH_DB.prepare('SELECT role FROM member WHERE "organizationId"=?1 AND "userId"=?2 LIMIT 1').bind(orgId,userId).first<{role:string}>();
  if(!member)return Response.json({error:"You are no longer a member of the selected GearStock company."},{status:403});
  const tierRow=await env.AUTH_DB.prepare("SELECT tier FROM gearstock_tenant_tiers WHERE org_id=?1").bind(orgId).first<{tier:string}>();
  const tier=tierRow?.tier==="enterprise"?"enterprise":"shared";
  const role=member.role==="owner"||member.role==="admin"?member.role:"member";
  const props:TenantContext={userId,orgId,role,tier,requestId:incoming.headers.get("cf-ray")??crypto.randomUUID()};
  const mcp=createMcpHandler(()=>createServer(props),{route:"/mcp",legacy:"reject",authContext:{props:{...props}}});
  return mcp(incoming,env,ctx);
 },{
  resource:env.MCP_RESOURCE,
  issuer:expectedIssuer,
  requiredScopes:["mcp:read"],
  challengeScopes:["openid","profile","mcp:read"]
 });
 return handler(request);
}

async function hashToken(token:string):Promise<string>{
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token));
 return Array.from(new Uint8Array(digest)).map(v=>v.toString(16).padStart(2,"0")).join("");
}
export default {
 async fetch(request:Request,env:Env,ctx:ExecutionContext):Promise<Response>{
  const url=new URL(request.url);
  const auth=createAuth(env);
  if(url.pathname==="/gearstock-logo.png"&&request.method==="GET")return env.ASSETS.fetch(request);
  if(url.pathname==="/.well-known/oauth-protected-resource"||url.pathname==="/.well-known/oauth-protected-resource/mcp"||url.pathname==="/.well-known/oauth-authorization-server"||url.pathname==="/.well-known/oauth-authorization-server/api/auth"||url.pathname==="/.well-known/openid-configuration"||url.pathname==="/.well-known/openid-configuration/api/auth")return auth.handler(request);
  if(url.pathname==="/api/auth/sign-up/email"&&request.method==="POST"){
   const body=await request.json() as Record<string,unknown>;
   delete body.oauth_query;
   return auth.handler(new Request(request,{body:JSON.stringify(body)}));
  }
  if(url.pathname.startsWith("/api/auth/"))return auth.handler(request);
  if(url.pathname==="/sign-in"&&request.method==="GET")return signInPage(url);
  if(url.pathname==="/consent"&&request.method==="GET")return consent(request,auth);
  if(url.pathname==="/select-organization"&&request.method==="GET")return organizationPicker(request,auth);
  if(url.pathname==="/invite/accept")return acceptInvitation(request,env,auth);
  if(url.pathname==="/stripe/webhook")return handleStripeWebhook(request,env);
  if(url.pathname==="/billing/success"&&request.method==="GET")return billingResultPage("success",url.searchParams.get("session_id"));
  if(url.pathname==="/billing/cancel"&&request.method==="GET")return billingResultPage("cancel",url.searchParams.get("session_id"));
  if(url.pathname==="/"&&request.method==="GET")return Response.json({service:"GearStock multi-tenant sales MCP",status:"ok",step:20,mcpEndpoint:"/mcp"});
  if(url.pathname==="/mcp"&&request.method==="POST")return handleMcp(request,env,ctx,auth);
  if(url.pathname==="/mcp")return new Response("MCP endpoint accepts POST only.",{status:405});
  return new Response("Not found",{status:404});
 },
 async queue(batch:MessageBatch<unknown>,env:Env):Promise<void>{
  const requestId="queue:"+batch.queue;
  return withSpan("queue.consume",{
   "messaging.destination.name":batch.queue,
   "messaging.batch.message_count":batch.messages.length,
   "gearstock.request_id":requestId
  },async()=>{
   if(batch.queue==="learn-mcp-step-20-events-dlq"){
    await consumeEventDeadLetterBatch(batch as MessageBatch<EventDispatchMessage>,env);
    return;
   }
   if(batch.queue==="learn-mcp-step-20-events-dispatch"){
    await consumeEventDispatchBatch(batch as MessageBatch<EventDispatchMessage>,env);
    return;
   }
   if(batch.queue==="learn-mcp-step-20-order-imports-dlq"){
    await consumeOrderImportDeadLetterBatch(batch as MessageBatch<OrderImportMessage>,env);
    return;
   }
   if(batch.queue==="learn-mcp-step-20-order-imports"){
    await consumeOrderImportBatch(batch as MessageBatch<OrderImportMessage>,env);
    return;
   }
   console.error("Unknown queue delivery",{queue:batch.queue});
   for(const message of batch.messages)message.ack();
  });
 },
 async scheduled(event:ScheduledController,env:Env,ctx:ExecutionContext):Promise<void>{
  ctx.waitUntil(withSpan("cron.publish_event_outbox",{
   "gearstock.cron":"event_outbox_publisher",
   "scheduled_time":event.scheduledTime
  },()=>publishPendingEvents(env)));
 }
} satisfies ExportedHandler<Env>;
