import {readFile,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
const root=process.cwd();
const markdown=await readFile(resolve(root,"skills","monthly-sales-review","SKILL.md"),"utf8");
if(!markdown.startsWith("---\nname: monthly-sales-review\n"))throw new Error("The monthly-sales-review skill needs valid frontmatter and its matching name.");
if(markdown.length>24000)throw new Error("The shared skill exceeds the 24 KB limit.");
const output="/* Generated from skills/monthly-sales-review/SKILL.md. Do not edit by hand. */\nexport const MONTHLY_SALES_REVIEW_SKILL = "+JSON.stringify(markdown)+";\n";
await writeFile(resolve(root,"src","generated","skills.ts"),output,"utf8");
console.log("Built the shared monthly-sales-review skill.");
