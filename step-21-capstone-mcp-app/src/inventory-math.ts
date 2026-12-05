export interface StockProjection{onHand:number;reserved:number;incoming:number;reorderPoint:number;reorderQuantity:number;}
export interface SupplierOffer{supplierId:string;supplierName:string;unitPrice:number;currency:string;availableQuantity:number;leadTimeDays:number;}
export function projectedAvailable(stock:StockProjection):number{return stock.onHand-stock.reserved+stock.incoming;}
export function calculateReorderQuantity(stock:StockProjection):number{
 const deficit=Math.max(0,stock.reorderPoint-projectedAvailable(stock));
 return deficit===0?0:Math.max(stock.reorderQuantity,deficit);
}
export function rankSupplierOffers<T extends SupplierOffer>(offers:T[]):T[]{
 return [...offers].sort((a,b)=>(a.availableQuantity>0?0:1)-(b.availableQuantity>0?0:1)||a.unitPrice-b.unitPrice||b.availableQuantity-a.availableQuantity||a.leadTimeDays-b.leadTimeDays||a.supplierName.localeCompare(b.supplierName));
}
export function inventoryValue(rows:Array<{onHand:number;unitCost:number}>):number{
 return Number(rows.reduce((total,row)=>total+row.onHand*row.unitCost,0).toFixed(2));
}
export function validateMovement(type:"receipt"|"usage"|"adjustment",delta:number):boolean{
 if(!Number.isFinite(delta)||!Number.isSafeInteger(delta)||delta===0)return false;
 if(type==="receipt")return delta>0;
 if(type==="usage")return delta<0;
 return true;
}
