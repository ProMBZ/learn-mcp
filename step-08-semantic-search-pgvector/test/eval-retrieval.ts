import {config} from "dotenv";
import {readFile} from "node:fs/promises";
import {Client} from "pg";
config({path:".dev.vars"});
type Case={orgId:string;question:string;expectedDocumentId:string|null;shouldAbstain:boolean};
const cases=JSON.parse(await readFile("test/evals/retrieval.json","utf8")) as Case[];
const accountId=process.env.CLOUDFLARE_ACCOUNT_ID;
const token=process.env.CLOUDFLARE_AI_API_TOKEN;
const connectionString=process.env.TEST_DATABASE_URL;
if(!accountId||!token||!connectionString)throw new Error("Set CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_AI_API_TOKEN and a least-privilege TEST_DATABASE_URL.");
const apiUrl="https://api.cloudflare.com/client/v4/accounts/"+accountId+"/ai/run/@cf/baai/bge-m3";
async function embed(text:string):Promise<number[]>{
 const response=await fetch(apiUrl,{method:"POST",headers:{"authorization":"Bearer "+token,"content-type":"application/json"},body:JSON.stringify({text:[text]})});
 if(!response.ok)throw new Error("Workers AI embedding failed: HTTP "+response.status);
 const body=await response.json() as {result?:{data?:number[][]};data?:number[][]};
 const vector=(body.result?.data??body.data)?.[0];
 if(!vector||vector.length!==1024)throw new Error("Unexpected bge-m3 vector.");
 return vector;
}
function literal(vector:number[]):string{return "["+vector.map(x=>Number(x.toFixed(8))).join(",")+"]";}
const threshold=0.35;
const client=new Client({connectionString,application_name:"gearstock-step-08-retrieval-eval"});
client.on("error",error=>console.error("Retrieval eval DB error:",error.message));
async function main():Promise<void>{
 await client.connect();
 let passed=0;const failures:string[]=[];
 try{
  for(const test of cases){
   await client.query("BEGIN");
   try{
    await client.query("SELECT set_config('app.tenant_id',$1,true)",[test.orgId]);
    const vector=literal(await embed(test.question));
    const result=await client.query(
     "SELECT document_id,1-(embedding <=> $2::vector) AS similarity FROM policy_passages WHERE org_id=$1 ORDER BY embedding <=> $2::vector LIMIT 1",
     [test.orgId,vector]
    );
    const top=result.rows[0] as {document_id:string;similarity:number}|undefined;
    const score=top?Number(top.similarity):0;
    const abstained=!top||score<threshold;
    const correct=test.shouldAbstain?abstained:!abstained&&top?.document_id===test.expectedDocumentId;
    if(correct)passed+=1;
    else failures.push(test.orgId+" | "+test.question+" | top="+(top?.document_id??"none")+" score="+score);
   }finally{await client.query("ROLLBACK");}
  }
 }finally{await client.end();}
 console.log("Retrieval eval: "+passed+"/"+cases.length+" passed at threshold "+threshold);
 for(const failure of failures)console.error("FAIL:",failure);
 if(failures.length)process.exitCode=1;
}
main().catch(error=>{console.error(error instanceof Error?error.stack:error);process.exitCode=1;});