import {hasCallerControlledTenantSelector,hasConfirmationGap} from "./check-architecture.mjs";
if(!hasCallerControlledTenantSelector('inputSchema: z.object({orgId: z.string()})'))throw new Error("Architecture guard failed to detect a caller-controlled tenant.");
if(hasCallerControlledTenantSelector('inputSchema: z.object({partId: z.string(), quantity: z.number()})'))throw new Error("Architecture guard falsely rejected a normal tool.");
if(!hasConfirmationGap('const ACTIONS={record_stock_movement:{phrase:"CONFIRM"}};',"approve_purchase_order"))throw new Error("Architecture guard failed to detect a missing confirmation action.");
if(hasConfirmationGap('const ACTIONS={approve_purchase_order:{phrase:"CONFIRM"}};',"approve_purchase_order"))throw new Error("Architecture guard falsely rejected an existing confirmation action.");
console.log("PASS: architecture guard self-tests.");
