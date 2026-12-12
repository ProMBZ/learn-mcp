import {describe,expect,it} from "vitest";
import {tenantEnvelope,tenantKey,tenantObjectName} from "../src/tenant";
import type {TenantContext} from "../src/types";

const tenant:TenantContext={
 userId:"user-1",orgId:"org-1",role:"admin",tier:"shared",requestId:"req-123"
};
describe("tenant-scoped names and envelopes",()=>{
 it("prefixes KV keys with the verified company identifier",()=>{
  expect(tenantKey(tenant,"settings")).toBe("org:org-1:settings");
  expect(tenantKey(tenant,"cache","sales:summary")).toBe("org:org-1:cache:sales%3Asummary");
 });
 it("creates separate durable object names for different companies",()=>{
  expect(tenantObjectName(tenant)).toBe("gearstock-org-org-1");
  expect(tenantObjectName({...tenant,orgId:"org-2"})).not.toBe(tenantObjectName(tenant));
 });
 it("creates a minimal envelope without adding client-controlled tenant data",()=>{
  expect(tenantEnvelope(tenant)).toEqual({orgId:"org-1",userId:"user-1",requestId:"req-123"});
 });
});

