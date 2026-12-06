import {describe,expect,it} from "vitest";
import {billingStatusFromStripe,isStripeTestSecret,planKeyForStripePrice,shouldPreserveFreePlan,stripeCheckoutPaymentSettled,stripeInvoiceSubscriptionId,verifyStripeSignature} from "../src/billing";

async function sign(payload:string,secret:string,timestamp:number):Promise<string>{
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const digest=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(timestamp+"."+payload));
 return Array.from(new Uint8Array(digest)).map(value=>value.toString(16).padStart(2,"0")).join("");
}

describe("Stripe test-mode safeguards",()=>{
 it("accepts only test-mode secret keys",()=>{
  expect(isStripeTestSecret("sk_test_12345678901234567890")).toBe(true);
  expect(isStripeTestSecret("sk_live_12345678901234567890")).toBe(false);
  expect(isStripeTestSecret("sk_test_")).toBe(false);
  expect(isStripeTestSecret(undefined)).toBe(false);
 });
 it("maps only explicitly configured Price IDs to paid plans",()=>{
  expect(planKeyForStripePrice("price_pro","price_pro","price_team")).toBe("pro");
  expect(planKeyForStripePrice("price_team","price_pro","price_team")).toBe("team");
  expect(planKeyForStripePrice("price_other","price_pro","price_team")).toBe(null);
  expect(planKeyForStripePrice(undefined,"price_pro","price_team")).toBe(null);
 });
 it("activates a paid plan only when Checkout payment settles",()=>{
  expect(stripeCheckoutPaymentSettled("checkout.session.completed","paid")).toBe(true);
  expect(stripeCheckoutPaymentSettled("checkout.session.completed","no_payment_required")).toBe(true);
  expect(stripeCheckoutPaymentSettled("checkout.session.completed","unpaid")).toBe(false);
  expect(stripeCheckoutPaymentSettled("checkout.session.async_payment_succeeded","unpaid")).toBe(true);
 });
 it("preserves the existing Free plan through incomplete or failed first payment",()=>{
  expect(shouldPreserveFreePlan("free","past_due")).toBe(true);
  expect(shouldPreserveFreePlan("free","active")).toBe(false);
  expect(shouldPreserveFreePlan("pro","past_due")).toBe(false);
  expect(shouldPreserveFreePlan("team","past_due")).toBe(false);
 });
 it("reads legacy and current Stripe invoice subscription references",()=>{
  expect(stripeInvoiceSubscriptionId({subscription:"sub_legacy"})).toBe("sub_legacy");
  expect(stripeInvoiceSubscriptionId({parent:{subscription_details:{subscription:"sub_current"}}})).toBe("sub_current");
  expect(stripeInvoiceSubscriptionId({customer:"cus_without_subscription"})).toBe(null);
 });
 it("only treats active and trialing subscriptions as paid access",()=>{
  expect(billingStatusFromStripe("active")).toBe("active");
  expect(billingStatusFromStripe("trialing")).toBe("active");
  for(const status of ["incomplete","incomplete_expired","past_due","canceled","unpaid","paused","unknown"]){
   expect(billingStatusFromStripe(status)).toBe("past_due");
  }
 });
 it("verifies a valid timestamped Stripe signature",async()=>{
  const payload=JSON.stringify({id:"evt_test",type:"checkout.session.completed"});
  const secret="whsec_test_signing_secret";
  const timestamp=1_800_000_000;
  const signature=await sign(payload,secret,timestamp);
  expect(await verifyStripeSignature(payload,"t="+timestamp+",v1="+signature,secret,timestamp)).toBe(true);
 });
 it("rejects tampering, stale signatures and malformed headers",async()=>{
  const payload=JSON.stringify({id:"evt_test",type:"checkout.session.completed"});
  const secret="whsec_test_signing_secret";
  const timestamp=1_800_000_000;
  const signature=await sign(payload,secret,timestamp);
  expect(await verifyStripeSignature(payload+" ", "t="+timestamp+",v1="+signature,secret,timestamp)).toBe(false);
  expect(await verifyStripeSignature(payload,"t="+timestamp+",v1="+signature,secret,timestamp+301)).toBe(false);
  expect(await verifyStripeSignature(payload,"v1="+signature,secret,timestamp)).toBe(false);
  expect(await verifyStripeSignature(payload,"t="+timestamp+",v1="+signature,"sk_live_never",timestamp)).toBe(false);
 });
});
