import {tracing} from "cloudflare:workers";
export type SpanAttributes=Record<string,string|number|boolean|undefined>;
const SENSITIVE=/(token|secret|password|email|prompt|payload|body|authorization|cookie|note|supplier|part|sku)/i;
function safeAttributes(input:SpanAttributes):SpanAttributes{
 const output:SpanAttributes={};
 for(const [key,value] of Object.entries(input)){
  if(SENSITIVE.test(key)||value===undefined)continue;
  if(typeof value==="string")output[key]=value.slice(0,128);
  else if(typeof value==="number"&&Number.isFinite(value))output[key]=value;
  else if(typeof value==="boolean")output[key]=value;
 }
 return output;
}
export async function withSpan<T>(name:string,attributes:SpanAttributes,operation:()=>T|Promise<T>):Promise<T>{
 return tracing.enterSpan(name,async span=>{
  span.setAttribute("service.name","gearstock-inventory");
  span.setAttribute("gearstock.step",21);
  span.setAttributes(safeAttributes(attributes));
  const started=Date.now();
  try{const result=await operation();span.setAttribute("duration_ms",Date.now()-started);span.setStatus({code:"ok"});return result;}
  catch(error){span.setAttribute("duration_ms",Date.now()-started);span.setAttribute("error.type",error instanceof Error?error.name:"unknown");span.setStatus({code:"error"});throw error;}
 });
}
