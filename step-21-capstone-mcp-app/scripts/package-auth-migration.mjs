import {readdir,readFile,writeFile} from "node:fs/promises";
import {join} from "node:path";

const root=process.cwd();
const generatedDir=join(root,"db","auth-drizzle-migrations");
const output=join(root,"migrations","0001_better_auth.sql");
const generated=(await readdir(generatedDir,{withFileTypes:true}))
  .filter(entry=>entry.isFile()&&entry.name.endsWith(".sql"))
  .map(entry=>entry.name)
  .sort();

if(generated.length===0) {
  throw new Error("Drizzle did not generate a SQL migration in db/auth-drizzle-migrations.");
}

const sql=(await Promise.all(generated.map(name=>readFile(join(generatedDir,name),"utf8"))))
  .map(value=>value.trim())
  .filter(Boolean)
  .join("\n\n");

const normalized=sql.toLowerCase().replace(/["`]/g,"").replace(/_/g,"");
const required=[
  "user","session","account","verification",
  "organization","member","invitation","jwks",
  "oauthclient","oauthaccesstoken","oauthrefreshtoken",
  "oauthconsent","oauthclientassertion","oauthresource","oauthclientresource",
];
const missing=required.filter(table=>!new RegExp("create\\s+table\\s+(?:if\\s+not\\s+exists\\s+)?"+table+"\\b","i").test(normalized));
if(missing.length) {
  throw new Error("Generated Better Auth migration is missing required tables: "+missing.join(", ")+". Check auth.schema.config.ts and the Better Auth plugin versions.");
}

const generatedMigration="-- Generated from Better Auth 1.7.29 plugins. Review before applying to D1.\n"+sql+"\n";
let existing;
try {
  existing=await readFile(output,"utf8");
} catch(error) {
  if(error.code!=="ENOENT") throw error;
}
if(existing!==undefined) {
  if(existing!==generatedMigration) {
    throw new Error("migrations/0001_better_auth.sql differs from the current generated schema. It was not overwritten. Review the schema change and create a new numbered migration.");
  }
  console.log("Verified migrations/0001_better_auth.sql matches the current Better Auth and Drizzle-generated schema.");
} else {
  await writeFile(output,generatedMigration,"utf8");
  console.log("Created migrations/0001_better_auth.sql from "+generated.length+" Drizzle migration file(s).");
}
console.log("Included Better Auth core, organization, JWT and MCP OAuth tables.");
