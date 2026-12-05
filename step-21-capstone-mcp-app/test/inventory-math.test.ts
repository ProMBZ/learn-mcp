import {describe,expect,it} from "vitest";
import {calculateReorderQuantity,inventoryValue,projectedAvailable,rankSupplierOffers,validateMovement} from "../src/inventory-math";
describe("inventory stock calculations",()=>{
 it("subtracts reservations and adds incoming purchase orders",()=>{
  expect(projectedAvailable({onHand:8,reserved:3,incoming:4,reorderPoint:10,reorderQuantity:12})).toBe(9);
  expect(calculateReorderQuantity({onHand:8,reserved:3,incoming:4,reorderPoint:10,reorderQuantity:12})).toBe(12);
 });
 it("returns no recommendation when projected stock is at or above the reorder point",()=>{
  expect(calculateReorderQuantity({onHand:15,reserved:2,incoming:0,reorderPoint:10,reorderQuantity:8})).toBe(0);
  expect(calculateReorderQuantity({onHand:3,reserved:0,incoming:9,reorderPoint:10,reorderQuantity:4})).toBe(0);
 });
 it("uses the larger of the standard order quantity and the stock deficit",()=>{
  expect(calculateReorderQuantity({onHand:2,reserved:0,incoming:0,reorderPoint:10,reorderQuantity:5})).toBe(8);
 });
 it("ranks available supplier references by price, then availability and lead time",()=>{
  const offers=[
   {supplierId:"b",supplierName:"Beta",unitPrice:10,currency:"USD",availableQuantity:4,leadTimeDays:2},
   {supplierId:"a",supplierName:"Alpha",unitPrice:10,currency:"USD",availableQuantity:8,leadTimeDays:4},
   {supplierId:"c",supplierName:"Gamma",unitPrice:9,currency:"USD",availableQuantity:0,leadTimeDays:9}
  ];
  expect(rankSupplierOffers(offers).map(item=>item.supplierId)).toEqual(["a","b","c"]);
 });
 it("calculates inventory value without binary-cent drift",()=>{
  expect(inventoryValue([{onHand:3,unitCost:1.1},{onHand:2,unitCost:4.25}])).toBe(11.8);
 });
 it("validates signed stock movement direction",()=>{
  expect(validateMovement("receipt",3)).toBe(true);
  expect(validateMovement("receipt",-3)).toBe(false);
  expect(validateMovement("usage",-3)).toBe(true);
  expect(validateMovement("usage",3)).toBe(false);
  expect(validateMovement("adjustment",-1)).toBe(true);
  expect(validateMovement("adjustment",0)).toBe(false);
  expect(validateMovement("receipt",1.5)).toBe(false);
 });
});
