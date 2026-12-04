import type {TenantContext,TenantEnvelope} from "./types";

export function tenantKey(context:Pick<TenantContext,"orgId">,...parts:string[]):string {
  const safe=[context.orgId,...parts].map((part)=>encodeURIComponent(part));
  return "org:"+safe.join(":");
}

export function tenantObjectName(context:Pick<TenantContext,"orgId">):string {
  return "gearstock-org-"+encodeURIComponent(context.orgId);
}

export function tenantEnvelope(context:Pick<TenantContext,"orgId"|"userId"|"requestId">):TenantEnvelope {
  return {orgId:context.orgId,userId:context.userId,requestId:context.requestId};
}