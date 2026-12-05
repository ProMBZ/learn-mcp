import type {TenantContext} from "./types";
export function tenantKey(context:Pick<TenantContext,"orgId">,...parts:string[]):string{
 return "org:"+[context.orgId,...parts].map(part=>encodeURIComponent(part)).join(":");
}
