import {readFile} from "node:fs/promises";
const config=JSON.parse(await readFile(new URL("../wrangler.jsonc",import.meta.url),"utf8"));
const environments=[["dev",config],...Object.entries(config.env??{})];
const names=new Set(),databaseIds=new Set(),hyperdriveIds=new Set(),resources=new Set();
const requireProvisioned=process.argv.includes("--require-provisioned");
const targetIndex=process.argv.indexOf("--target-env");
const targetEnvironment=targetIndex>=0?process.argv[targetIndex+1]:undefined;
if(targetEnvironment&&!["dev","staging","production"].includes(targetEnvironment))throw new Error("Target environment must be dev, staging or production.");
for(const [name,env] of environments){
 if(typeof env.name!=="string"||!env.name.includes("step-21"))throw new Error(name+" Worker name must identify Step 21.");
 if(names.has(env.name))throw new Error("Worker names must be unique.");names.add(env.name);
 const db=env.d1_databases?.find(binding=>binding.binding==="AUTH_DB");
 if(!db||!db.database_name||!db.database_id)throw new Error(name+" AUTH_DB binding is incomplete.");
 if(databaseIds.has(db.database_id))throw new Error("D1 IDs must be unique per environment.");databaseIds.add(db.database_id);
 const hd=env.hyperdrive?.find(binding=>binding.binding==="HYPERDRIVE_SHARED");
 if(!hd?.id)throw new Error(name+" shared Hyperdrive binding is missing.");
 if(hyperdriveIds.has(hd.id))throw new Error("Hyperdrive IDs must be unique per environment.");hyperdriveIds.add(hd.id);
 for(const key of ["AUTH_BASE_URL","MCP_RESOURCE","PUBLIC_BASE_URL"])if(typeof env.vars?.[key]!=="string")throw new Error(name+" is missing "+key);
 const origin=new URL(env.vars.MCP_RESOURCE).origin;
 if(resources.has(origin))throw new Error("Each environment must have a distinct MCP resource origin.");resources.add(origin);
 if(requireProvisioned&&(!targetEnvironment||targetEnvironment===name)){
  for(const value of [db.database_id,hd.id,env.vars.MCP_RESOURCE,env.vars.AUTH_BASE_URL,env.vars.PUBLIC_BASE_URL])
   if(String(value).includes("REPLACE_WITH"))throw new Error(name+" still has placeholder resource IDs or endpoint values.");
 }
}
console.log("PASS: dev, staging and production use distinct Step 21 names, D1, Hyperdrive and endpoints.");
