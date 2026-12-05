import {env} from "cloudflare:test";
import {describe,expect,it} from "vitest";
import {isStripeTestSecret,planKeyForStripePrice,verifyStripeSignature} from "../src/billing";

function toHex(value:ArrayBuffer):string{
 return Array.from(new Uint8Array(value)).map(byte=>byte.toString(16).padStart(2,"0")).join("");
}
async function signedHeader(payload:string,secret:string,timestamp:number):Promise<string>{
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const signature=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(timestamp+"."+payload));
 return "t="+timestamp+",v1="+toHex(signature);
}
describe("Stripe billing safeguards",()=>{
 it("allows only test-mode API secrets",()=>{
  expect(isStripeTestSecret("sk_test_1234567890123456")).toBe(true);
  expect(isStripeTestSecret("sk_live_1234567890123456")).toBe(false);
  expect(isStripeTestSecret(undefined)).toBe(false);
 });
 it("maps only configured Stripe prices to paid plans",()=>{
  expect(planKeyForStripePrice("price_pro","price_pro","price_team")).toBe("pro");
  expect(planKeyForStripePrice("price_team","price_pro","price_team")).toBe("team");
  expect(planKeyForStripePrice("price_unknown","price_pro","price_team")).toBeNull();
 });
 it("verifies Stripe HMAC, payload integrity and timestamp tolerance",async()=>{
  const secret="whsec_test_webhook_secret_that_is_long_enough";
  const payload=JSON.stringify({id:"evt_test_01",type:"checkout.session.completed"});
  const now=1_800_000_000;
  const header=await signedHeader(payload,secret,now);
  expect(await verifyStripeSignature(payload,header,secret,now)).toBe(true);
  expect(await verifyStripeSignature(payload+" ",header,secret,now)).toBe(false);
  expect(await verifyStripeSignature(payload,header,secret,now+301)).toBe(false);
  expect(await verifyStripeSignature(payload,header,"wrong-secret",now)).toBe(false);
 });
});
describe("company usage Durable Object",()=>{
 it("serializes concurrent calls, enforces the quota and deduplicates request IDs",async()=>{
  const companyId="usage-concurrency-"+crypto.randomUUID();
  const stub=env.COMPANY_USAGE.get(env.COMPANY_USAGE.idFromName(companyId));
  const month="2026-12";
  const calls=await Promise.all(Array.from({length:20},(_,index)=>stub.fetch("https://company-usage/consume",{
   method:"POST",headers:{"content-type":"application/json"},
   body:JSON.stringify({month,limit:5,requestId:"req-"+index})
  })));
  const results=await Promise.all(calls.map(response=>response.json() as Promise<{allowed:boolean;used:number}>));
  expect(results.filter(result=>result.allowed)).toHaveLength(5);
  expect(Math.max(...results.map(result=>result.used))).toBe(5);
  const duplicate=await stub.fetch("https://company-usage/consume",{
   method:"POST",headers:{"content-type":"application/json"},
   body:JSON.stringify({month,limit:5,requestId:"req-0"})
  });
  expect((await duplicate.json() as {allowed:boolean;duplicate:boolean;used:number})).toMatchObject({allowed:true,duplicate:true,used:5});
 });
 it("isolates usage between companies and resets the period",async()=>{
  const first=env.COMPANY_USAGE.get(env.COMPANY_USAGE.idFromName("usage-company-a-"+crypto.randomUUID()));
  const second=env.COMPANY_USAGE.get(env.COMPANY_USAGE.idFromName("usage-company-b-"+crypto.randomUUID()));
  const consume=(stub:DurableObjectStub,month:string,requestId:string)=>stub.fetch("https://company-usage/consume",{
   method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({month,limit:3,requestId})
  });
  await consume(first,"2026-12","a1");
  const secondUsage=await second.fetch("https://company-usage/usage",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({month:"2026-12",limit:3})});
  expect(await secondUsage.json()).toMatchObject({used:0,remaining:3});
  const reset=await first.fetch("https://company-usage/usage",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({month:"2027-01",limit:3})});
  expect(await reset.json()).toMatchObject({used:0,remaining:3});
 });
});
