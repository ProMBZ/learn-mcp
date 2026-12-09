import {requireMcpAuth} from "@better-auth/mcp";
import {verifyOAuthQueryParams} from "@better-auth/oauth-provider";
import {createMcpHandler} from "agents/mcp/server";
import {createAuth} from "./auth";
import {consentPage,errorPage,organizationPickerPage,signInPage} from "./pages";
import {createServer} from "./server";
import {tokenClaimsMatchResource} from "./security-utils";
import {billingReturnPage,handleStripeWebhook} from "./billing";
export {CompanyUsage} from "./company-usage";
import {ORG_CLAIM,type Env,type TenantContext} from "./types";

function signedOAuthQuery(url:URL):string{
 const signed=new Set(["sig","ba_param",...url.searchParams.getAll("ba_param")]);
 return new URLSearchParams([...url.searchParams].filter(([key])=>signed.has(key))).toString();
}
async function consent(request:Request,auth:ReturnType<typeof createAuth>):Promise<Response>{
 const query=signedOAuthQuery(new URL(request.url));
 const context=await auth.$context;
 if(!await verifyOAuthQueryParams(query,context.secret))return errorPage("The signed OAuth request is invalid or expired.");
 const params=new URLSearchParams(query);
 const clientId=params.get("client_id");
 if(!clientId)return errorPage("The OAuth request has no client identifier.");
 try{
  const client=await auth.api.getOAuthClientPublic({query:{client_id:clientId},headers:request.headers});
  const redirectUri=params.get("redirect_uri")??"";
  let clientHost=clientId,redirectHost=redirectUri;
  try{clientHost=new URL(clientId).host;}catch{}
  try{redirectHost=new URL(redirectUri).host||redirectUri;}catch{}
  return consentPage(client.client_name||"Unverified MCP client",clientHost,redirectHost,params.get("scope")??"",query);
 }catch{return errorPage("The client could not be verified for this authorization request.",403);}
}
async function organizationPicker(request:Request,auth:ReturnType<typeof createAuth>):Promise<Response>{
 const query=signedOAuthQuery(new URL(request.url));
 const organizations=await auth.api.listOrganizations({headers:request.headers});
 if(!organizations.length)return errorPage("Your account has no GearStock shop.",403);
 return organizationPickerPage(organizations.map(org=>({id:org.id,name:org.name})),query);
}
async function handleMcp(request:Request,env:Env,ctx:ExecutionContext,auth:ReturnType<typeof createAuth>):Promise<Response>{
 const authContext=await auth.$context;
 const issuer=authContext.baseURL;
 if(!issuer)return Response.json({error:"The authorization server issuer is not configured."},{status:500});
 const handler=requireMcpAuth(auth,async(incoming,claims)=>{
  if(!tokenClaimsMatchResource(claims,issuer,env.MCP_RESOURCE,Math.floor(Date.now()/1000))){
   return Response.json({error:"Access token issuer, audience or expiry is not valid for this GearStock server."},{status:401});
  }
  const userId=typeof claims.sub==="string"?claims.sub:"";
  const orgClaim=claims[ORG_CLAIM];
  const orgId=typeof orgClaim==="string"?orgClaim:"";
  if(!userId||!orgId)return Response.json({error:"Access token is missing its verified user or shop claim."},{status:403});
  const member=await env.AUTH_DB.prepare('SELECT role FROM member WHERE organization_id=?1 AND user_id=?2 LIMIT 1')
   .bind(orgId,userId).first<{role:string}>();
  if(!member)return Response.json({error:"You are no longer a member of the selected GearStock shop."},{status:403});
  const role=member.role==="owner"||member.role==="admin"?"manager":"staff";
  const tenant:TenantContext={userId,orgId,role,requestId:incoming.headers.get("cf-ray")??crypto.randomUUID()};
  const mcp=createMcpHandler(()=>createServer(tenant),{
   route:"/mcp",legacy:"reject",authContext:{props:{...tenant}}
  });
  return mcp(incoming,env,ctx);
 },{
  resource:env.MCP_RESOURCE,issuer,
  requiredScopes:["mcp:read"],
  challengeScopes:["openid","profile","mcp:read"]
 });
  try{
   return await handler(request);
  }catch(error){
   console.log("Step 21 MCP request failed",{
    errorType:error instanceof Error?error.name:"unknown",
    errorMessage:error instanceof Error?error.message:"unknown error"
   });
   return Response.json({error:"The GearStock MCP request failed before a tool result was produced."},{status:500});
  }
}
export default {
 async fetch(request:Request,env:Env,ctx:ExecutionContext):Promise<Response>{
  const url=new URL(request.url);
  if(url.pathname==="/stripe/webhook")return handleStripeWebhook(request,env);
  if(url.pathname==="/billing/success"&&request.method==="GET")return billingReturnPage("success");
  if(url.pathname==="/billing/cancel"&&request.method==="GET")return billingReturnPage("cancel");
  const auth=createAuth(env);
  if(url.pathname==="/.well-known/oauth-protected-resource"||
     url.pathname==="/.well-known/oauth-protected-resource/mcp"||
     url.pathname==="/.well-known/oauth-authorization-server"||
     url.pathname==="/.well-known/oauth-authorization-server/api/auth"||
     url.pathname==="/.well-known/openid-configuration"||
     url.pathname==="/.well-known/openid-configuration/api/auth")return auth.handler(request);
  if(url.pathname==="/api/auth/sign-up/email"&&request.method==="POST"){
   const body=await request.json() as Record<string,unknown>;
   delete body.oauth_query;
   return auth.handler(new Request(request,{body:JSON.stringify(body)}));
  }
  if(url.pathname.startsWith("/api/auth/"))return auth.handler(request);
  if(url.pathname==="/sign-in"&&request.method==="GET")return signInPage(url);
  if(url.pathname==="/consent"&&request.method==="GET")return consent(request,auth);
  if(url.pathname==="/select-organization"&&request.method==="GET")return organizationPicker(request,auth);
  if(url.pathname==="/"&&request.method==="GET")return Response.json({
   service:"GearStock inventory and purchasing MCP",status:"ok",step:21,mcpEndpoint:"/mcp"
  });
  // Let Streamable HTTP probes receive the OAuth challenge instead of a
  // generic 405. Authenticated clients still use POST for tool calls; GET is
  // handled by the same MCP/auth layer for clients that probe the endpoint.
  if(url.pathname==="/mcp"&&(request.method==="POST"||request.method==="GET"))return handleMcp(request,env,ctx,auth);
  if(url.pathname==="/mcp")return new Response("MCP endpoint supports GET and POST only.",{status:405,headers:{Allow:"GET, POST"}});
  return new Response("Not found.",{status:404});
 }
} satisfies ExportedHandler<Env>;
