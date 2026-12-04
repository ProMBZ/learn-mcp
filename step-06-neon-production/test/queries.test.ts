import {describe,expect,it} from "vitest";
import {BUSINESS_QUESTIONS,businessQuestionSql} from "../src/queries";
describe("predefined GearStock SQL",()=>{
 it("offers ten named questions",()=>expect(BUSINESS_QUESTIONS).toHaveLength(10));
 it("keeps each predefined query company scoped and parameterized",()=>{
  for(const question of BUSINESS_QUESTIONS){
   const sql=businessQuestionSql(question).toLowerCase();
   expect(sql).toContain("org_id = $1");
  }
 });
 it("rejects arbitrary SQL strings",()=>expect(()=>businessQuestionSql("select * from users" as never)).toThrow());
});