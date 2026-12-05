import {config} from "dotenv";
import {readdir,readFile} from "node:fs/promises";
import {join} from "node:path";
import {Client} from "pg";

config({path:".migration.env"});

async function main():Promise<void>{
 const target=(process.argv[2]??process.env.GEARSTOCK_ENV??"dev").toLowerCase();
 if(!["dev","staging","production"].includes(target))throw new Error("Environment must be dev, staging or production.");
 const variable="NEON_ADMIN_DATABASE_URL_"+target.toUpperCase();
 const connectionString=process.env[variable];
 if(!connectionString||connectionString.includes("REPLACE_WITH")||connectionString==="postgresql://...") {
  throw new Error("Set "+variable+" in .migration.env. Migrations never use an implicit shared URL.");
 }
 const client=new Client({connectionString,application_name:"gearstock-step-21-"+target+"-migrator"});
 client.on("error",error=>console.error("Migration client error:",error.name));
 await client.connect();
 try{
  const role=await client.query(
   "SELECT rolsuper,rolbypassrls,rolcreatedb,rolcreaterole,rolreplication,rolinherit FROM pg_roles WHERE rolname='gearstock_app'",
  );
  const flags=role.rows[0];
  if(!flags)throw new Error("The gearstock_app role does not exist. Run npm run db:provision-role:"+target+" first.");
  if(flags.rolsuper||flags.rolbypassrls||flags.rolcreatedb||flags.rolcreaterole||flags.rolreplication||flags.rolinherit) {
   throw new Error("gearstock_app has elevated role attributes. Re-run the role provisioner and verify the Neon role before migrating.");
  }
  const owned=await client.query(
   "SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_roles r ON r.oid=c.relowner WHERE n.nspname='public' AND c.relkind IN ('r','p') AND r.rolname='gearstock_app'",
  );
  if(owned.rowCount)throw new Error("gearstock_app must not own application tables: "+owned.rows.map(row=>row.relname).join(", "));

  await client.query("SELECT pg_advisory_lock(hashtext($1))",["gearstock-step-21-migrations-"+target]);
  try {
   await client.query("CREATE TABLE IF NOT EXISTS public.schema_migrations(name TEXT PRIMARY KEY,applied_at TIMESTAMPTZ NOT NULL DEFAULT now())");
   const directory=join(process.cwd(),"db","migrations");
   const files=(await readdir(directory)).filter(name=>name.endsWith(".sql")).sort();
   if(files.length===0)throw new Error("No Neon migrations found in db/migrations.");
   for(const name of files){
    const exists=await client.query("SELECT 1 FROM public.schema_migrations WHERE name=$1",[name]);
    if(exists.rowCount){console.log("Already applied:",name);continue;}
    const sql=await readFile(join(directory,name),"utf8");
    await client.query("BEGIN");
    try{
     await client.query(sql);
     await client.query("INSERT INTO public.schema_migrations(name) VALUES($1)",[name]);
     await client.query("COMMIT");
     console.log("Applied:",name,"to",target);
    }catch(error){await client.query("ROLLBACK");throw error;}
   }
  } finally {
   await client.query("SELECT pg_advisory_unlock(hashtext($1))",["gearstock-step-21-migrations-"+target]);
  }
 }finally{await client.end();}
}
main().catch(error=>{console.error(error instanceof Error?error.stack:error);process.exitCode=1;});
