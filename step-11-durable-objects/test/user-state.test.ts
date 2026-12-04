import {env} from "cloudflare:workers";
import {describe,expect,it} from "vitest";

async function call(stub:DurableObjectStub,path:string,body:unknown={}):Promise<Response>{
 return stub.fetch("https://user-state"+path,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});
}
describe("Step 11 Durable Object user state",()=>{
 it("keeps drafts in a named user/company object and supports add, read and clear",async()=>{
  const unique="test:"+crypto.randomUUID();
  const stub=env.USER_STATE.get(env.USER_STATE.idFromName(unique));
  const added=await call(stub,"/draft/add",{customerId:"cust-1",productId:"prod-1",quantity:2});
  expect(added.status).toBe(200);
  const body=await added.json() as {draft:{draftId:string;items:Array<{productId:string;quantity:number}>}};
  expect(body.draft.items).toEqual([{productId:"prod-1",quantity:2}]);
  const viewed=await call(stub,"/draft/get");
  expect((await viewed.json() as {draft:{draftId:string}}).draft.draftId).toBe(body.draft.draftId);
  const cleared=await call(stub,"/draft/clear");
  expect(cleared.status).toBe(200);
  expect((await (await call(stub,"/draft/get")).json() as {draft:null}).draft).toBeNull();
 });
 it("refuses to mix customers in a single draft",async()=>{
  const stub=env.USER_STATE.get(env.USER_STATE.idFromName("customer:"+crypto.randomUUID()));
  await call(stub,"/draft/add",{customerId:"cust-a",productId:"prod-a",quantity:1});
  const second=await call(stub,"/draft/add",{customerId:"cust-b",productId:"prod-b",quantity:1});
  expect(second.status).toBe(409);
 });
 it("enforces a durable fixed-window write quota",async()=>{
  const stub=env.USER_STATE.get(env.USER_STATE.idFromName("rate:"+crypto.randomUUID()));
  const results=[];
  for(let i=0;i<3;i+=1)results.push(await call(stub,"/rate-limit",{max:2,windowMs:60000}));
  expect(results[0].status).toBe(200);
  expect(results[1].status).toBe(200);
  expect(results[2].status).toBe(429);
  expect((await results[2].json() as {retryAfterSeconds:number}).retryAfterSeconds).toBeGreaterThan(0);
 });
});