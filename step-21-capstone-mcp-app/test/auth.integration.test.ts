/// <reference types="vite/client" />
import {env} from "cloudflare:workers";
import authMigration from "../migrations/0001_better_auth.sql?raw";
import securityMigration from "../migrations/0002_security.sql?raw";
import {describe,expect,it} from "vitest";
import {createAuth} from "../src/auth";
import type {Env} from "../src/types";

async function ensureD1Schema(bindings:Env):Promise<void>{
 const existing=await bindings.AUTH_DB.prepare(
  "SELECT count(*) AS count FROM sqlite_master WHERE type='table' AND name IN ('user','session','organization','member','gearstock_action_confirmations','gearstock_tool_audit')"
 ).first<{count:number}>();
 if(Number(existing?.count)===6)return;
 if(Number(existing?.count??0)>0)throw new Error("The D1 test database contains a partial authentication schema; use a fresh isolated binding.");
 const authSql=authMigration.replace(/^--[^\n]*\n/,"");
 for(const statement of authSql.split("--> statement-breakpoint").map(value=>value.trim()).filter(Boolean)){
  await bindings.AUTH_DB.prepare(statement).run();
 }
 for(const statement of securityMigration.split(";").map(value=>value.trim()).filter(Boolean)){
  await bindings.AUTH_DB.prepare(statement).run();
 }
 const verify=await bindings.AUTH_DB.prepare(
  "SELECT count(*) AS count FROM sqlite_master WHERE type='table' AND name IN ('user','session','organization','member','gearstock_action_confirmations','gearstock_tool_audit')"
 ).first<{count:number}>();
 if(Number(verify?.count)!==6)throw new Error("The committed D1 migrations did not create every required authentication and security table.");
}

describe("Better Auth D1 integration",()=>{
 it("creates a user, a default organization, membership and active session using the committed schema",async()=>{
  const bindings=env as unknown as Env;
  await ensureD1Schema(bindings);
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
