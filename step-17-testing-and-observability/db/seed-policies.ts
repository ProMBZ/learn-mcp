import {config} from "dotenv";
import {Client} from "pg";
config({path:".dev.vars"});
const accountId=process.env.CLOUDFLARE_ACCOUNT_ID;
const token=process.env.CLOUDFLARE_AI_API_TOKEN;
const connectionString=process.env.NEON_ADMIN_DATABASE_URL;
if(!accountId||!token||!connectionString)throw new Error("Set CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_AI_API_TOKEN and NEON_ADMIN_DATABASE_URL in .dev.vars.");
const apiUrl="https://api.cloudflare.com/client/v4/accounts/"+accountId+"/ai/run/@cf/baai/bge-m3";

const documents=[
 {orgId:"demo-org",id:"policy-parts-returns",title:"Parts returns and warranty policy",passages:[
  "Unopened standard-stock parts may be returned within 30 calendar days when the original packaging is intact and the receipt or invoice is provided.",
  "Electrical components such as alternators, control modules and sensors cannot be returned after installation or if their tamper seal has been broken.",
  "Warranty claims must include the original invoice, vehicle registration details and clear photographs of the failed part. Manufacturer warranty terms determine the coverage period."
 ]},
 {orgId:"demo-org",id:"policy-purchasing-approvals",title:"Supplier purchasing approval policy",passages:[
  "Any parts purchase with a total value above 500 US dollars requires approval from the shop owner before the order is placed.",
  "Purchases above 250 US dollars require two written supplier quotes unless the part is needed for a same-day safety-critical repair and the shop manager records the exception.",
  "Approved supplier invoices are normally paid on net 15 terms. A deposit or different payment term must be recorded and approved before the purchase order is sent."
 ]},
 {orgId:"demo-enterprise-org",id:"policy-enterprise-returns",title:"Enterprise parts returns policy",passages:[
  "Unused standard-stock parts may be returned within 14 calendar days with the original packaging and invoice. A 10 percent restocking fee applies to an accepted return.",
  "Special-order electrical parts and electronic control modules are non-returnable after the supplier confirms the order. Installed parts are not eligible for a stock return.",
  "Warranty claims must be lodged within five business days after the failure is identified and include the job card, invoice and diagnostic evidence."
 ]},
 {orgId:"demo-enterprise-org",id:"policy-enterprise-purchasing",title:"Enterprise procurement approval policy",passages:[
  "A purchase order above 1000 US dollars requires written approval from the operations director before the supplier is contacted.",
  "Purchases above 500 US dollars require at least two comparable supplier quotes. The procurement manager records the selected supplier and the reason for selection.",
  "Special-order items require a 50 percent deposit from the customer before procurement may place the supplier order."
 ]}
];
const targetOrgId=process.argv[2]??"demo-org";
const targetDocuments=documents.filter(document=>document.orgId==="demo-org").map(document=>({...document,orgId:targetOrgId}));

const productDescriptions=[
 ["prod-001","Ceramic brake pads","Low-dust ceramic front disc brake pads for routine passenger-car brake service. Designed to reduce brake dust and noise."],
 ["prod-002","Oil filter","Spin-on engine oil filter for routine oil and filter service. Replace during scheduled engine oil maintenance."],
 ["prod-003","Cabin air filter","Pleated cabin air filter that removes dust and pollen from the vehicle HVAC airflow."],
 ["prod-004","AGM battery","Absorbent glass mat 12-volt automotive battery for vehicles with start-stop systems and high electrical loads."],
 ["prod-005","DOT 4 brake fluid","DOT 4 hydraulic brake fluid for brake system service and fluid replacement."],
 ["prod-006","Synthetic oil 5W-30","Full synthetic 5W-30 engine oil for modern passenger cars that specify this viscosity."],
 ["prod-007","Wiper blade set","Front windshield wiper blade pair for clear visibility in rain and road spray."],
 ["prod-008","Wheel bearing","Replacement sealed wheel bearing assembly for wheel hub and chassis repair."]
];

async function embedBatch(texts:string[]):Promise<number[][]>{
 const response=await fetch(apiUrl,{method:"POST",headers:{"authorization":"Bearer "+token,"content-type":"application/json"},body:JSON.stringify({text:texts})});
 if(!response.ok)throw new Error("Workers AI embedding request failed: HTTP "+response.status);
 const body=await response.json() as {success?:boolean;result?:{data?:number[][]};data?:number[][];errors?:Array<{message?:string}>};
 const vectors=body.result?.data??body.data;
 if(!Array.isArray(vectors)||vectors.length!==texts.length||vectors.some(vector=>!Array.isArray(vector)||vector.length!==1024))throw new Error("Workers AI returned an unexpected embedding response shape.");
 return vectors;
}
function literal(vector:number[]):string{return "["+vector.map(value=>Number(value.toFixed(8))).join(",")+"]";}

async function main():Promise<void>{
 const entries=targetDocuments.flatMap(document=>document.passages.map((text,passageNo)=>({document,text,passageNo:passageNo+1})));
 const productTexts=productDescriptions.map(row=>row[2]);
 const vectors=await embedBatch([...entries.map(entry=>entry.text),...productTexts]);
 const client=new Client({connectionString,application_name:"gearstock-step-08-vector-seed"});
 client.on("error",error=>console.error("Vector seed client error:",error.message));
 await client.connect();
 try{
  await client.query("BEGIN");
  for(let i=0;i<entries.length;i+=1){
   const entry=entries[i];
   if(entry.passageNo===1){
    await client.query("INSERT INTO policy_documents(org_id,document_id,title,created_by) VALUES($1,$2,$3,$4) ON CONFLICT(org_id,document_id) DO UPDATE SET title=EXCLUDED.title",
     [entry.document.orgId,entry.document.id,entry.document.title,"seed-script"]);
    await client.query("DELETE FROM policy_passages WHERE org_id=$1 AND document_id=$2",[entry.document.orgId,entry.document.id]);
   }
   await client.query("INSERT INTO policy_passages(org_id,document_id,passage_no,content,embedding) VALUES($1,$2,$3,$4,$5::vector)",
    [entry.document.orgId,entry.document.id,entry.passageNo,entry.text,literal(vectors[i])]);
  }
  const offset=entries.length;
  for(let i=0;i<productDescriptions.length;i+=1){
   const [productId,name,description]=productDescriptions[i];
   await client.query("UPDATE products SET product_name=$3,description=$4,description_embedding=$5::vector WHERE org_id=$1 AND product_id=$2",
     [targetOrgId,productId,name,description,literal(vectors[offset+i])]);
  }
  await client.query("COMMIT");
  console.log("Seeded "+entries.length+" passages across two demo tenants and embedded "+productDescriptions.length+" catalogue products.");
 }catch(error){await client.query("ROLLBACK");throw error;}
 finally{await client.end();}
}
main().catch(error=>{console.error(error instanceof Error?error.stack:error);process.exitCode=1;});
