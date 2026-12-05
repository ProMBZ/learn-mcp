import {config} from "dotenv";
import {Client} from "pg";
config({path:".dev.vars"});

const targetOrgId=process.argv[2];
if(!targetOrgId||targetOrgId==="demo-org")throw new Error("Usage: npm run db:seed -- <your-company-org-id>; target must not be demo-org.");
if(!/^[a-zA-Z0-9_-]{3,128}$/.test(targetOrgId))throw new Error("Company ID contains unsupported characters.");
const connectionString=process.env.NEON_ADMIN_DATABASE_URL;
if(!connectionString)throw new Error("Set NEON_ADMIN_DATABASE_URL in .dev.vars.");
const client=new Client({connectionString,application_name:"gearstock-step-08-demo-seed"});
client.on("error",error=>console.error("Seed client error:",error.message));

async function main():Promise<void>{
 await client.connect();
 await client.query("BEGIN");
 try{
  await client.query("INSERT INTO customers(org_id,customer_id,customer_name,email,city) SELECT $1,customer_id,customer_name,email,city FROM customers WHERE org_id='demo-org' ON CONFLICT DO NOTHING",[targetOrgId]);
  await client.query("INSERT INTO categories(org_id,category_id,category_name) SELECT $1,category_id,category_name FROM categories WHERE org_id='demo-org' ON CONFLICT DO NOTHING",[targetOrgId]);
  await client.query("INSERT INTO products(org_id,product_id,product_name,category_id,catalog_price,description,description_embedding) SELECT $1,product_id,product_name,category_id,catalog_price,description,description_embedding FROM products WHERE org_id='demo-org' ON CONFLICT DO NOTHING",[targetOrgId]);
  await client.query("INSERT INTO orders(org_id,order_id,customer_id,order_date,status,created_at) SELECT $1,order_id,customer_id,order_date,status,created_at FROM orders WHERE org_id='demo-org' ON CONFLICT DO NOTHING",[targetOrgId]);
  await client.query("INSERT INTO order_items(org_id,order_id,line_no,product_id,quantity,unit_price) SELECT $1,order_id,line_no,product_id,quantity,unit_price FROM order_items WHERE org_id='demo-org' ON CONFLICT DO NOTHING",[targetOrgId]);
  await client.query("INSERT INTO policy_documents(org_id,document_id,title,created_by,created_at) SELECT $1,document_id,title,created_by,created_at FROM policy_documents WHERE org_id='demo-org' ON CONFLICT DO NOTHING",[targetOrgId]);
  await client.query("INSERT INTO policy_passages(org_id,document_id,passage_no,content,embedding) SELECT $1,document_id,passage_no,content,embedding FROM policy_passages WHERE org_id='demo-org' ON CONFLICT DO NOTHING",[targetOrgId]);
  await client.query("INSERT INTO tenant_settings(org_id) VALUES($1) ON CONFLICT DO NOTHING",[targetOrgId]);
  await client.query("COMMIT");
  console.log("Copied sales rows, product embeddings and policy passages into company:",targetOrgId);
 }catch(error){await client.query("ROLLBACK");throw error;}
 finally{await client.end();}
}
main().catch(error=>{console.error(error instanceof Error?error.stack:error);process.exitCode=1;});