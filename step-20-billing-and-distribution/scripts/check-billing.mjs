import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
const root=process.cwd();
const read=path=>readFile(resolve(root,path),"utf8");
const config=JSON.parse(await read("wrangler.jsonc"));
const types=await read("src/types.ts");
const billing=await read("src/billing.ts");
const meter=await read("src/company-usage.ts");
const migration=await read("db/migrations/012_billing.sql");
const distribution=await read("DISTRIBUTION.md");
const vars=await read(".dev.vars.example");
const configs=[config,...Object.values(config.env??{})];
for(const item of configs){
 if(!item.durable_objects?.bindings?.some(binding=>binding.name==="COMPANY_USAGE"&&binding.class_name==="CompanyUsage"))throw new Error("COMPANY_USAGE Durable Object binding is missing.");
 if(!item.migrations?.some(migration=>migration.new_sqlite_classes?.includes("CompanyUsage")))throw new Error("CompanyUsage migration is missing.");
}
for(const field of ["STRIPE_SECRET_KEY","STRIPE_WEBHOOK_SECRET","STRIPE_PRICE_PRO","STRIPE_PRICE_TEAM","DISTRIBUTION_MODE"])if(!types.includes(field))throw new Error("Missing Env field: "+field);
for(const token of ["sk_test_","stripe-signature","lookupBillingOrgByCheckoutSession","checkPlanAndConsumeToolCall","COMPANY_USAGE"])if(!billing.includes(token))throw new Error("Billing code is missing required safeguard: "+token);
for(const token of ["storage.transaction","monthly_limit_reached","requestIds"])if(!meter.includes(token))throw new Error("Usage meter is missing concurrency/idempotency safeguard: "+token);
for(const token of ["FORCE ROW LEVEL SECURITY","lookup_billing_org_for_checkout","record_billing_checkout_directory","stripe_webhook_events"])if(!migration.includes(token))throw new Error("Billing migration is missing: "+token);
for(const token of ["DISTRIBUTION_MODE=public","sk_test_","20 concurrent"])if(!distribution.includes(token))throw new Error("Distribution runbook is incomplete: "+token);
if(!vars.includes("sk_test_REPLACE")||/^\\s*STRIPE_SECRET_KEY=sk_live_/m.test(vars))throw new Error("The local example must contain test placeholders only.");
console.log("PASS: Step 20 billing, quota, webhook, isolation and distribution safeguards are present.");
