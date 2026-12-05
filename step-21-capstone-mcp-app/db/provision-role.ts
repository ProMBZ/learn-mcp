import {config} from "dotenv";
import {Client} from "pg";

config({path:".migration.env"});

const ROLE_NAME="gearstock_app";
const ENVIRONMENTS=["dev","staging","production"] as const;
type Environment=typeof ENVIRONMENTS[number];

function envTarget():Environment {
  const target=(process.argv[2]??process.env.GEARSTOCK_ENV??"dev").toLowerCase();
  if(!ENVIRONMENTS.includes(target as Environment)) {
    throw new Error("Environment must be dev, staging or production.");
  }
  return target as Environment;
}

function required(name:string):string {
  const value=process.env[name]?.trim();
  if(!value||value==="postgresql://..."||value.includes("REPLACE_WITH")) {
    throw new Error("Set "+name+" in the ignored .migration.env file.");
  }
  return value;
}

async function executeRoleDdl(client:Client,action:"CREATE"|"ALTER",password:string):Promise<void> {
  const template=action==="CREATE"
    ? "CREATE ROLE %I WITH LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS"
    : "ALTER ROLE %I WITH LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS";
  const result=await client.query("SELECT format($1::text,$2::text,$3::text) AS statement",[template,ROLE_NAME,password]);
  await client.query(result.rows[0].statement as string);
}

async function main():Promise<void> {
  const target=envTarget();
  const adminUrl=required("NEON_ADMIN_DATABASE_URL_"+target.toUpperCase());
  const password=required("GEARSTOCK_APP_PASSWORD_"+target.toUpperCase());
  if(password.length<32) throw new Error("GEARSTOCK_APP_PASSWORD_"+target.toUpperCase()+" must contain at least 32 characters.");
  if(/[\s'";\\]/.test(password)) {
    throw new Error("Use a unique 32+ character alphanumeric password for the runtime role; avoid whitespace and URL-sensitive characters.");
  }

  const client=new Client({connectionString:adminUrl,application_name:"gearstock-step-21-role-provisioner-"+target});
  client.on("error",error=>console.error("Neon role provisioner connection error:",error.name));
  await client.connect();
  try {
    const admin=await client.query(
      "SELECT current_user AS role, rolsuper, rolcreaterole FROM pg_roles WHERE rolname=current_user",
    );
    if(!admin.rows[0]?.rolsuper&&!admin.rows[0]?.rolcreaterole) {
      throw new Error("The supplied Neon admin URL must use a database role allowed to create or alter roles.");
    }

    const existing=await client.query("SELECT 1 FROM pg_roles WHERE rolname=$1",[ROLE_NAME]);
    await executeRoleDdl(client,existing.rowCount?"ALTER":"CREATE",password);

    const dbGrant=await client.query(
      "SELECT format('GRANT CONNECT ON DATABASE %I TO %I',current_database(),$1::text) AS statement",
      [ROLE_NAME],
    );
    await client.query(dbGrant.rows[0].statement as string);
    await client.query('GRANT USAGE ON SCHEMA public TO "gearstock_app"');

    const verification=await client.query(
      "SELECT rolsuper,rolbypassrls,rolcreatedb,rolcreaterole,rolreplication,rolinherit FROM pg_roles WHERE rolname=$1",
      [ROLE_NAME],
    );
    const role=verification.rows[0];
    if(!role||role.rolsuper||role.rolbypassrls||role.rolcreatedb||role.rolcreaterole||role.rolreplication||role.rolinherit) {
      throw new Error("Runtime role still has an elevated role attribute; refusing to continue.");
    }
    const memberships=await client.query(
      "SELECT count(*)::int AS count FROM pg_auth_members WHERE member=(SELECT oid FROM pg_roles WHERE rolname=$1)",
      [ROLE_NAME],
    );
    if(Number(memberships.rows[0]?.count)!==0) {
      throw new Error("Runtime role belongs to another database role. Remove its memberships before continuing.");
    }
    const owned=await client.query(
      "SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_roles r ON r.oid=c.relowner WHERE n.nspname='public' AND c.relkind IN ('r','p') AND r.rolname=$1",
      [ROLE_NAME],
    );
    if(owned.rowCount) {
      throw new Error("gearstock_app must not own application tables. Existing ownership: "+owned.rows.map(row=>row.relname).join(", "));
    }
    console.log("PASS: "+target+" Neon role gearstock_app is non-owner, non-superuser, NOINHERIT and NOBYPASSRLS.");
    console.log("The role has CONNECT and public-schema USAGE. Apply the inventory migration next to grant table privileges.");
  } finally {
    await client.end();
  }
}

main().catch(error=>{
  console.error(error instanceof Error?error.stack:error);
  process.exitCode=1;
});
