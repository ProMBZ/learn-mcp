import {readFile,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
const root=process.cwd();
const markdown=await readFile(resolve(root,"skills","weekly-reorder-review","SKILL.md"),"utf8");
const normalized=markdown.replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n");
if(!normalized.startsWith("---\nname: weekly-reorder-review\n"))throw new Error("The weekly-reorder-review skill needs valid frontmatter and a matching name.");
if(new TextEncoder().encode(normalized).byteLength>24000)throw new Error("The shared skill exceeds 24 KB.");
await writeFile(resolve(root,"src","generated","skills.ts"),"/* Generated from skills/weekly-reorder-review/SKILL.md. */\nexport const WEEKLY_REORDER_REVIEW_SKILL = "+JSON.stringify(normalized)+";\n","utf8");
console.log("Built the weekly reorder review skill.");
