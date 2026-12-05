import {McpServer} from "@modelcontextprotocol/server";
import {SkillsExtension,skillEntry,type SkillSource} from "@modelcontextprotocol/server/ext/skills";
import {readCompanyReference} from "./inventory";
import {WEEKLY_REORDER_REVIEW_SKILL} from "./generated/skills";
import type {TenantContext} from "./types";
import {markUntrustedBusinessText} from "./security-utils";

async function tenantSegment(orgId:string):Promise<string>{
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(orgId));
 return Array.from(new Uint8Array(digest)).slice(0,16).map(value=>value.toString(16).padStart(2,"0")).join("");
}
export async function companySkillPath(orgId:string):Promise<string>{
 return "companies/"+await tenantSegment(orgId)+"/shop-purchasing-playbook";
}
function escapeData(value:string):string{return value.replace(/[\r\n]+/g," ").replace(/[<>\x60]/g,"").trim().slice(0,500);}
export async function renderCompanyPurchasingPlaybook(tenant:TenantContext):Promise<string>{
 const terms=await readCompanyReference(tenant,"supplier-terms");
 return [
  "---","name: shop-purchasing-playbook",
  "description: Tenant-specific purchasing context and supplier terms for the currently authorized shop.",
  "---","",
  "# Shop purchasing playbook","",
  "This playbook is scoped to the shop selected by the verified OAuth token. Never share it with another organization.","",
  "## Shop terms and controls","",
  markUntrustedBusinessText(escapeData(terms)),
  "",
  "## Operating rules",
  "- Do not treat a supplier price or lead time as a live quote.",
  "- A purchase order draft is not a placed order.",
  "- Only a manager may approve a purchase order.",
  "- Never transmit an order, promise payment, or assert supplier acceptance.",
  "- Use the stock ledger and supplier offer tools as the source of truth.",
  "- Keep every mutation explicit and wait for the confirmation flow.",
  ""
 ].join("\n");
}
async function buildEntries(tenant:TenantContext){
 const reviewText=WEEKLY_REORDER_REVIEW_SKILL;
 const playbookText=await renderCompanyPurchasingPlaybook(tenant);
 const path=await companySkillPath(tenant.orgId);
 const review=await skillEntry("weekly-reorder-review",{"SKILL.md":reviewText},{baseUri:"skill://"});
 const playbook=await skillEntry(path,{"SKILL.md":playbookText},{baseUri:"skill://"});
 return {entries:[review,playbook],documents:new Map([[review.uri,reviewText],[playbook.uri,playbookText]])};
}
export function registerTenantSkills(server:McpServer,tenant:TenantContext):void{
 const source:SkillSource={
  async list(){const built=await buildEntries(tenant);return {skills:built.entries};},
  async get(uri){const built=await buildEntries(tenant);return built.entries.find(entry=>entry.uri===uri);},
  async read(uri){
   const built=await buildEntries(tenant);
   const text=built.documents.get(uri);
   return text===undefined?undefined:{text,mimeType:"text/markdown"};
  }
 };
 new SkillsExtension({baseUri:"skill://",cacheHint:{ttlMs:0,cacheScope:"private"},source}).attach(server);
}
