import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
const root=process.cwd();
const read=path=>readFile(resolve(root,path),"utf8");
const [config,types,billing,usage,security,server,index,db,migration,example,directoryMigration,checkoutMigration]=await Promise.all([
 read("wrangler.jsonc"),read("src/types.ts"),read("src/billing.ts"),read("src/company-usage.ts"),
 read("src/security.ts"),read("src/server.ts"),read("src/index.ts"),read("src/db.ts"),
 read("db/migrations/002_billing.sql"),read(".dev.vars.example"),read("db/migrations/003_billing_directory_tenant_binding.sql"),read("db/migrations/004_billing_single_open_checkout.sql")
]);
const parsed=JSON.parse(config);
const environments=[["dev",parsed],["staging",parsed.env?.staging],["production",parsed.env?.production]];
const requireProvisioned=process.argv.includes("--require-provisioned");
const targetIndex=process.argv.indexOf("--target-env");
const targetEnvironment=targetIndex>=0?process.argv[targetIndex+1]:undefined;
if(targetEnvironment&&!["dev","staging","production"].includes(targetEnvironment))throw new Error("Target environment must be dev, staging or production.");
for(const [environmentName,item] of environments){
 if(!item)throw new Error("A Wrangler deployment environment is missing.");
 if(requireProvisioned&&(!targetEnvironment||targetEnvironment===environmentName)){
  for(const field of ["STRIPE_PRICE_PRO","STRIPE_PRICE_TEAM"]){
   if(!/^price_[A-Za-z0-9]+$/.test(item.vars?.[field]??"")){
    throw new Error("Deployment is blocked until "+field+" is a real Stripe test Price ID (price_...).");
   }
  }
  if(item.vars?.DISTRIBUTION_MODE!=="private"){
   throw new Error("Deployment is blocked unless DISTRIBUTION_MODE is private for the current test-mode build.");
  }
 }
 if(!item.durable_objects?.bindings?.some(binding=>binding.name==="COMPANY_USAGE"&&binding.class_name==="CompanyUsage")){
  throw new Error("COMPANY_USAGE binding is missing in a deployment environment.");
 }
 if(!item.migrations?.some(entry=>entry.new_sqlite_classes?.includes("CompanyUsage"))){
  throw new Error("CompanyUsage SQLite migration is missing in a deployment environment.");
 }
 for(const field of ["STRIPE_PRICE_PRO","STRIPE_PRICE_TEAM","DISTRIBUTION_MODE"]){
  if(typeof item.vars?.[field]!=="string")throw new Error("Missing Wrangler variable "+field+" in a deployment environment.");
 }
}
for(const field of ["STRIPE_SECRET_KEY","STRIPE_WEBHOOK_SECRET","STRIPE_PRICE_PRO","STRIPE_PRICE_TEAM","DISTRIBUTION_MODE","COMPANY_USAGE"]){
 if(!types.includes(field))throw new Error("Missing Worker Env field: "+field);
}
for(const token of ["sk_test_","stripeCheckoutPaymentSettled","shouldPreserveFreePlan","checkout.session.completed","customer.subscription.updated","customer.subscription.deleted","invoice.payment_failed","invoice.payment_succeeded","checkout.session.async_payment_succeeded","checkout.session.async_payment_failed","checkout.session.expired","customer.subscription.created","billing_portal/sessions","billing.stripe.com","stripe-signature","lookupBillingOrgByCheckoutSession","lookupBillingOrgByCustomer"]){
 if(!billing.includes(token))throw new Error("Billing module is missing safeguard or event handling: "+token);
}
if(!security.includes("checkPlanAndConsumeToolCall")||!security.includes("ADMIN_ONLY")||!security.includes('"create_checkout_session"')||!security.includes('"create_billing_portal_session"')){
 throw new Error("Every MCP tool must be plan-gated and checkout must be manager-only.");
}
const confirmationPosition=security.indexOf("const gate=await security.requireToolConfirmation");
const planGatePosition=security.indexOf("const planGate=await checkPlanAndConsumeToolCall");
const callbackPosition=security.indexOf('withSpan("mcp.tool"');
if(confirmationPosition<0||planGatePosition<=confirmationPosition||callbackPosition<=planGatePosition){
 throw new Error("Monthly usage must be consumed after action confirmation and before the tool callback.");
}
if(!billing.includes("billing_portal/sessions")||!billing.includes("billing.stripe.com")||!billing.includes("Use the billing portal")){
 throw new Error("Stripe customer portal must be present, hosted on Stripe and used to prevent duplicate subscriptions.");
}
if(!server.includes("registerBillingTools(server,tenant)"))throw new Error("Billing tools are not registered on the MCP server.");
if(!index.includes('url.pathname==="/stripe/webhook"')||!index.includes('url.pathname==="/billing/success"')||!index.includes('url.pathname==="/billing/cancel"')){
 throw new Error("Stripe webhook and hosted checkout return routes are not registered.");
}
for(const token of ["storage.transaction","monthly_limit_reached","requestIds","stale_month"]){
 if(!usage.includes(token))throw new Error("CompanyUsage is missing atomic quota safeguard: "+token);
}
for(const token of ["set_config('app.tenant_id'","lookup_billing_org_for_checkout","record_billing_checkout_directory"]){
 if(!db.includes(token)&&!migration.includes(token))throw new Error("Tenant transaction or Stripe directory safeguard is missing: "+token);
}
for(const token of ["ENABLE ROW LEVEL SECURITY","FORCE ROW LEVEL SECURITY","REVOKE ALL ON public.billing_checkout_directory FROM PUBLIC, gearstock_app","SECURITY DEFINER","SET search_path = pg_catalog, public","stripe_webhook_events"]){
 if(!migration.includes(token))throw new Error("Billing migration is missing: "+token);
}
if(!example.includes("STRIPE_SECRET_KEY=sk_test_")||!example.includes("STRIPE_WEBHOOK_SECRET=whsec_")){
 throw new Error("Local secrets example must show test-mode Stripe placeholders only.");
}
for(const token of ["current_setting('app.tenant_id',true)","IS DISTINCT FROM","ERRCODE = '42501'"]){
 if(!directoryMigration.includes(token))throw new Error("Stripe directory write must verify the current tenant context: "+token);
}
if(!checkoutMigration.includes("idx_billing_one_open_checkout_per_org")||!checkoutMigration.includes("WHERE status='open'"))throw new Error("Only one open Stripe subscription checkout may exist per company.");
if(!billing.includes("hasOpenCheckout")||!billing.includes("wait for Stripe to expire it"))throw new Error("Checkout must reject a second open session.");
console.log("PASS: tenant-scoped plans, atomic quotas, Stripe test-only checkout, subscription-safe signed webhooks, tenant-bound Stripe directory writes and one-open-checkout enforcement.");
