import type { SalesReportSummary } from "./types";

export interface SalesReportRow {
  orderId: string;
  orderDate: string;
  status: string;
  customerId: string;
  customerName: string;
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
}

interface MonthlyTotals {
  revenue: number;
  units: number;
  orders: Set<string>;
}
interface ProductTotals {
  productId: string;
  name: string;
  revenue: number;
  units: number;
}
interface CustomerTotals {
  customerId: string;
  name: string;
  revenue: number;
  orders: Set<string>;
}
export interface SalesReportAccumulator {
  periodStart: string;
  periodEnd: string;
  currency: string;
  totalRevenue: number;
  totalUnits: number;
  orderIds: Set<string>;
  statusCounts: Map<string, number>;
  monthOrders: Map<string, MonthlyTotals>;
  products: Map<string, ProductTotals>;
  customers: Map<string, CustomerTotals>;
}

/** Convert the user-facing inclusive end date to PostgreSQL's exclusive bound. */
export function exclusiveReportEndDate(periodEnd: string): string {
  const end = new Date(periodEnd + "T00:00:00.000Z");
  end.setUTCDate(end.getUTCDate() + 1);
  return end.toISOString().slice(0, 10);
}

export function reportPeriodDays(periodStart: string, periodEnd: string): number {
  const start = new Date(periodStart + "T00:00:00.000Z");
  const end = new Date(periodEnd + "T00:00:00.000Z");
  return (end.getTime() - start.getTime()) / 86_400_000;
}
export function maxReportEndDate(periodStart: string, years: number): string {
  const start = new Date(periodStart + "T00:00:00.000Z");
  const originalMonth = start.getUTCMonth();
  start.setUTCFullYear(start.getUTCFullYear() + years);
  // setUTCFullYear rolls February 29 into March in a non-leap year; clamp to February 28.
  if (originalMonth === 1 && periodStart.slice(5, 10) === "02-29" && start.getUTCMonth() === 2) {
    start.setUTCDate(0);
  }
  return start.toISOString().slice(0, 10);
}
export function requiresLongReportConfirmation(periodStart: string, periodEnd: string): boolean {
  return periodEnd > maxReportEndDate(periodStart, 1);
}
export function validateSalesReportPeriod(
  periodStart: string,
  periodEnd: string,
): { ok: true } | { ok: false; reason: string } {
  const validDate = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value + "T00:00:00.000Z");
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  };

  if (!validDate(periodStart) || !validDate(periodEnd)) {
    return { ok: false, reason: "Dates must be real YYYY-MM-DD calendar dates." };
  }
  const days = reportPeriodDays(periodStart, periodEnd);
  if (days <= 0) return { ok: false, reason: "periodEnd must be later than periodStart." };
  if (periodEnd > maxReportEndDate(periodStart, 5)) {
    return { ok: false, reason: "A sales report can cover at most five calendar years." };
  }
  return { ok: true };
}

export function createSalesReportAccumulator(
  periodStart: string,
  periodEnd: string,
  currency: string,
): SalesReportAccumulator {
  return {
    periodStart,
    periodEnd,
    currency,
    totalRevenue: 0,
    totalUnits: 0,
    orderIds: new Set<string>(),
    statusCounts: new Map<string, number>(),
    monthOrders: new Map<string, MonthlyTotals>(),
    products: new Map<string, ProductTotals>(),
    customers: new Map<string, CustomerTotals>(),
  };
}

export function addSalesReportRow(
  accumulator: SalesReportAccumulator,
  row: SalesReportRow,
): void {
  const quantity = Number(row.quantity);
  const unitPrice = Number(row.unitPrice);
  if (!Number.isFinite(quantity) || quantity < 0 || !Number.isFinite(unitPrice) || unitPrice < 0) {
    throw new Error("Report source contains a non-numeric quantity or unit price.");
  }
  const revenue = quantity * unitPrice;
  const month = row.orderDate.slice(0, 7);

  accumulator.totalRevenue += revenue;
  accumulator.totalUnits += quantity;

  if (!accumulator.orderIds.has(row.orderId)) {
    accumulator.orderIds.add(row.orderId);
    accumulator.statusCounts.set(
      row.status,
      (accumulator.statusCounts.get(row.status) ?? 0) + 1,
    );
  }

  let monthTotals = accumulator.monthOrders.get(month);
  if (!monthTotals) {
    monthTotals = { revenue: 0, units: 0, orders: new Set<string>() };
    accumulator.monthOrders.set(month, monthTotals);
  }
  monthTotals.revenue += revenue;
  monthTotals.units += quantity;
  monthTotals.orders.add(row.orderId);

  let product = accumulator.products.get(row.productId);
  if (!product) {
    product = { productId: row.productId, name: row.productName, revenue: 0, units: 0 };
    accumulator.products.set(row.productId, product);
  }
  product.revenue += revenue;
  product.units += quantity;

  let customer = accumulator.customers.get(row.customerId);
  if (!customer) {
    customer = {
      customerId: row.customerId,
      name: row.customerName,
      revenue: 0,
      orders: new Set<string>(),
    };
    accumulator.customers.set(row.customerId, customer);
  }
  customer.revenue += revenue;
  customer.orders.add(row.orderId);
}

const money = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function finalizeSalesReport(
  accumulator: SalesReportAccumulator,
): SalesReportSummary {
  const monthly = [...accumulator.monthOrders.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([month, value]) => ({
      month,
      revenue: money(value.revenue),
      orders: value.orders.size,
      units: value.units,
    }));

  const topProducts = [...accumulator.products.values()]
    .sort((left, right) => right.revenue - left.revenue)
    .slice(0, 10)
    .map((item) => ({
      productId: item.productId,
      name: item.name,
      revenue: money(item.revenue),
      units: item.units,
    }));

  const topCustomers = [...accumulator.customers.values()]
    .sort((left, right) => right.revenue - left.revenue)
    .slice(0, 10)
    .map((item) => ({
      customerId: item.customerId,
      name: item.name,
      revenue: money(item.revenue),
      orders: item.orders.size,
    }));

  return {
    periodStart: accumulator.periodStart,
    periodEnd: accumulator.periodEnd,
    currency: accumulator.currency,
    totals: {
      revenue: money(accumulator.totalRevenue),
      orders: accumulator.orderIds.size,
      units: accumulator.totalUnits,
    },
    monthly,
    topProducts,
    topCustomers,
    statusCounts: Object.fromEntries(accumulator.statusCounts),
  };
}
