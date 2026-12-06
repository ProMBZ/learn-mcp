import {readFile} from "node:fs/promises";

const base=new URL("../",import.meta.url);
async function read(path){return readFile(new URL(path,base),"utf8");}
const [migration,schema,auth,index,security]=await Promise.all([
  read("migrations/0001_better_auth.sql"),
  read("db/auth-schema.ts"),
  read("src/auth.ts"),
  read("src/index.ts"),
  read("src/security.ts"),
]);
const normalized=migration.toLowerCase().replace(/["`]/g,"").replace(/_/g,"");
const required=[
  "user","session","account","verification",
  "organization","member","invitation","jwks",
  "oauthclient","oauthaccesstoken","oauthrefreshtoken",
  "oauthconsent","oauthclientassertion","oauthresource","oauthclientresource",
];
for(const table of required){
  const pattern=new RegExp("create\\s+table\\s+(?:if\\s+not\\s+exists\\s+)?"+table+"\\b","i");
  if(!pattern.test(normalized))throw new Error("Better Auth D1 migration is missing required table: "+table);
}
for(const [table,column] of [
  ["member","organization_id"],["member","user_id"],["member","created_at"],
  ["session","user_id"],["session","active_organization_id"],["session","token"],
]){
  const tableMatch=migration.match(new RegExp("CREATE TABLE \\x60?"+table+"\\x60? \\(([\\s\\S]*?)\\n\\);","i"));
  if(!tableMatch||!new RegExp("\\x60"+column+"\\x60","i").test(tableMatch[1])){
    throw new Error("Better Auth migration is missing expected physical column "+table+"."+column);
  }
}
for(const token of [
  'organizationId: text("organization_id")',
  'userId: text("user_id")',
  'activeOrganizationId: text("active_organization_id")',
]){
  if(!schema.includes(token))throw new Error("Generated Drizzle schema is missing mapping: "+token);
}
if(!auth.includes('import { drizzleAdapter } from "@better-auth/drizzle-adapter"')||
   !auth.includes('import { drizzle } from "drizzle-orm/d1"')||
   !auth.includes('drizzleAdapter(authDatabase, { provider: "sqlite", schema: authSchema })')){
  throw new Error("Better Auth runtime must use the generated Drizzle schema through the D1 Drizzle adapter.");
}
for(const [label,source,expected] of [
  ["session organization lookup",auth,"organization_id AS orgId FROM member WHERE user_id = ?1 ORDER BY created_at ASC"],
  ["session active organization update",auth,"SET active_organization_id = ?1 WHERE token = ?2"],
  ["MCP membership lookup",index,"WHERE organization_id=?1 AND user_id=?2"],
  ["tool membership recheck",security,"WHERE organization_id=?1 AND user_id=?2"],
]){
  if(!source.includes(expected))throw new Error("Runtime D1 column mapping is inconsistent in "+label+".");
}
for(const [label,source] of [["auth.ts",auth],["index.ts",index],["security.ts",security]]){
  if(source.includes('"organizationId"')||source.includes('"userId"')||source.includes('"activeOrganizationId"')){
    throw new Error("Found stale camelCase raw D1 column reference in "+label+".");
  }
}
console.log("PASS: Better Auth schema tables, generated physical columns, D1 Drizzle adapter and raw SQL column mappings are consistent.");
