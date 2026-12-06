import {env} from "cloudflare:workers";
import {describe,expect,it} from "vitest";
import {createAuth} from "../src/auth";
import type {Env} from "../src/types";

describe("Better Auth D1 integration",()=>{
 it("creates a user, a default organization, membership and active session using the committed schema",async()=>{
  const bindings=env as unknown as Env;
  const auth=createAuth(bindings);
  const email="gearstock-"+crypto.randomUUID()+"@example.invalid";
  const response=await auth.handler(new Request(bindings.AUTH_BASE_URL+"/api/auth/sign-up/email",{
   method:"POST",
   headers:{"content-type":"application/json","origin":bindings.AUTH_BASE_URL},
   body:JSON.stringify({
    name:"GearStock Integration Test",
    email,
    password:"GearStock-Test-Password-2026!"
   })
  }));
  const body=await response.json() as {user?:{id?:string;email?:string};token?:string;message?:string};
  expect(response.status).toBe(200);
  expect(body.user?.id).toBeTruthy();
  expect(body.user?.email).toBe(email);
  expect(body.token).toBeTruthy();

  const userId=body.user!.id!;
  const membership=await bindings.AUTH_DB.prepare(
   "SELECT organization_id AS orgId,role FROM member WHERE user_id=?1 ORDER BY created_at ASC LIMIT 1"
  ).bind(userId).first<{orgId:string;role:string}>();
  expect(membership?.orgId).toBeTruthy();
  expect(membership?.role).toBe("admin");

  const organization=await bindings.AUTH_DB.prepare(
   "SELECT id,name,slug FROM organization WHERE id=?1"
  ).bind(membership!.orgId).first<{id:string;name:string;slug:string}>();
  expect(organization?.id).toBe(membership!.orgId);
  expect(organization?.name).toContain("GearStock");
  expect(organization?.slug).toMatch(/^shop-[a-f0-9]{10}$/);

  const session=await bindings.AUTH_DB.prepare(
   "SELECT active_organization_id AS orgId,token FROM session WHERE user_id=?1 ORDER BY created_at DESC LIMIT 1"
  ).bind(userId).first<{orgId:string|null;token:string}>();
  expect(session?.orgId).toBe(membership!.orgId);
  expect(session?.token).toBeTruthy();
 });
});
