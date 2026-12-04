import {env} from "cloudflare:workers";
export const EMBEDDING_DIMENSIONS=1024;

function normalize(values:number[]):number[]{
 const magnitude=Math.sqrt(values.reduce((sum,value)=>sum+value*value,0));
 if(magnitude===0)throw new Error("Cannot normalize an empty embedding.");
 return values.map(value=>value/magnitude);
}

/** Deterministic test-only embedding; not a semantic model and never for production. */
export function deterministicEmbedding(text:string):number[]{
 const values=new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
 const normalized=text.toLocaleLowerCase();
 for(let index=0;index<normalized.length;index+=1){
  const code=normalized.charCodeAt(index);
  const slot=(code*31+index*17+(index%7)*113)%EMBEDDING_DIMENSIONS;
  values[slot]+=(code%29+1)/29;
 }
 if(values.every(value=>value===0))values[0]=1;
 return normalize(values);
}

export async function embedText(text:string):Promise<number[]>{
 const clean=text.trim();
 if(!clean)throw new Error("Embedding input cannot be empty.");
 if(env.EMBEDDING_MODE==="deterministic")return deterministicEmbedding(clean);
 const result=await env.AI.run("@cf/baai/bge-m3",{text:[clean]}) as {data?:number[][]};
 const vector=result.data?.[0];
 if(!Array.isArray(vector)||vector.length!==EMBEDDING_DIMENSIONS){
  throw new Error("Workers AI returned an unexpected bge-m3 embedding shape.");
 }
 if(vector.some(value=>!Number.isFinite(value)))throw new Error("Workers AI returned a non-finite embedding value.");
 return vector;
}

export function vectorLiteral(vector:number[]):string{
 if(vector.length!==EMBEDDING_DIMENSIONS||vector.some(value=>!Number.isFinite(value))){
  throw new Error("pgvector values must contain exactly 1,024 finite numbers.");
 }
 return "["+vector.map(value=>Number(value.toFixed(8))).join(",")+"]";
}