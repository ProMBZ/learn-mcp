import {readFile} from "node:fs/promises";

const path=new URL("../migrations/0001_better_auth.sql",import.meta.url);
let sql;
try {
  sql=(await readFile(path,"utf8")).toLowerCase().replace(/["`]/g,"").replace(/_/g,"");
} catch(error) {
  if(error.code==="ENOENT") {
    throw new Error("Missing migrations/0001_better_auth.sql. Run npm run auth:migration:generate and commit the generated migration.");
  }
  throw error;
}
const required=[
  "user","session","account","verification",
  "organization","member","invitation","jwks",
  "oauthclient","oauthaccesstoken","oauthrefreshtoken",
  "oauthconsent","oauthclientassertion","oauthresource","oauthclientresource",
];
for(const table of required) {
  const pattern=new RegExp("create\\s+table\\s+(?:if\\s+not\\s+exists\\s+)?"+table+"\\b","i");
  if(!pattern.test(sql)) throw new Error("Better Auth D1 migration is missing required table: "+table);
}
console.log("PASS: Better Auth core, organization, JWT and MCP OAuth D1 tables are present.");
