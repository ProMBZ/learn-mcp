import {describe,expect,it} from "vitest";
import {consumeUsageState,parseUsageInput,type UsageState} from "../src/company-usage";

describe("company usage meter state transitions",()=>{
 it("validates calendar month, limit and request identifier",()=>{
  expect(parseUsageInput({month:"2026-12",limit:500,requestId:"req-1"})).toEqual({month:"2026-12",limit:500,requestId:"req-1"});
  expect(parseUsageInput({month:"2026-13",limit:500})).toBeNull();
  expect(parseUsageInput({month:"2026-12",limit:0})).toBeNull();
  expect(parseUsageInput({month:"2026-12",limit:500,requestId:""})).toBeNull();
 });
 it("increments once and returns the existing result for a duplicate request",()=>{
  const first=consumeUsageState(undefined,{month:"2026-12",limit:2,requestId:"ray-1:get_my_stock"});
  expect(first.result).toMatchObject({allowed:true,duplicate:false,used:1,remaining:1});
  const repeated=consumeUsageState(first.nextState,{month:"2026-12",limit:2,requestId:"ray-1:get_my_stock"});
  expect(repeated.nextState).toBeUndefined();
  expect(repeated.result).toMatchObject({allowed:true,duplicate:true,used:1,remaining:1});
 });
 it("enforces the monthly limit without changing the stored counter",()=>{
  const full:UsageState={month:"2026-12",used:2,requestIds:["a","b"]};
  const result=consumeUsageState(full,{month:"2026-12",limit:2,requestId:"c"});
  expect(result.nextState).toBeUndefined();
  expect(result.result).toMatchObject({allowed:false,reason:"monthly_limit_reached",used:2,remaining:0});
 });
 it("resets usage on a later calendar month but rejects stale months",()=>{
  const stored:UsageState={month:"2026-12",used:500,requestIds:["last"]};
  const next=consumeUsageState(stored,{month:"2027-01",limit:500,requestId:"jan-1"});
  expect(next.nextState).toMatchObject({month:"2027-01",used:1});
  const stale=consumeUsageState(stored,{month:"2026-11",limit:500,requestId:"old"});
  expect(stale.nextState).toBeUndefined();
  expect(stale.result.reason).toBe("stale_month");
 });
 it("bounds retained idempotency keys",()=>{
  const ids=Array.from({length:256},(_,index)=>"old-"+index);
  const stored:UsageState={month:"2026-12",used:256,requestIds:ids};
  const next=consumeUsageState(stored,{month:"2026-12",limit:1000,requestId:"new"});
  expect(next.nextState?.requestIds).toHaveLength(256);
  expect(next.nextState?.requestIds.at(-1)).toBe("new");
  expect(next.nextState?.requestIds).not.toContain("old-0");
 });
});
