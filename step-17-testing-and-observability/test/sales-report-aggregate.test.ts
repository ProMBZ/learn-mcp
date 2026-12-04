import { describe, expect, it } from "vitest";
import {
  addSalesReportRow,
  createSalesReportAccumulator,
  finalizeSalesReport,
} from "../src/sales-report-aggregate";

describe("sales report aggregation", () => {
  it("computes totals, distinct orders, monthly revenue and top entities", () => {
    const accumulator = createSalesReportAccumulator(
      "2026-01-01",
      "2027-01-01",
      "USD",
    );
    addSalesReportRow(accumulator, {
      orderId: "order-1",
      orderDate: "2026-01-15",
      status: "completed",
      customerId: "cust-1",
      customerName: "North Garage",
      productId: "part-1",
      productName: "Brake pads",
      quantity: 2,
      unitPrice: 25,
    });
    addSalesReportRow(accumulator, {
      orderId: "order-1",
      orderDate: "2026-01-15",
      status: "completed",
      customerId: "cust-1",
      customerName: "North Garage",
      productId: "part-2",
      productName: "Brake rotor",
      quantity: 1,
      unitPrice: 40,
    });
    addSalesReportRow(accumulator, {
      orderId: "order-2",
      orderDate: "2026-02-02",
      status: "open",
      customerId: "cust-2",
      customerName: "West Auto",
      productId: "part-1",
      productName: "Brake pads",
      quantity: 1,
      unitPrice: 25,
    });

    expect(finalizeSalesReport(accumulator)).toEqual({
      periodStart: "2026-01-01",
      periodEnd: "2027-01-01",
      currency: "USD",
      totals: { revenue: 115, orders: 2, units: 4 },
      monthly: [
        { month: "2026-01", revenue: 90, orders: 1, units: 3 },
        { month: "2026-02", revenue: 25, orders: 1, units: 1 },
      ],
      topProducts: [
        { productId: "part-1", name: "Brake pads", revenue: 75, units: 3 },
        { productId: "part-2", name: "Brake rotor", revenue: 40, units: 1 },
      ],
      topCustomers: [
        { customerId: "cust-1", name: "North Garage", revenue: 90, orders: 1 },
        { customerId: "cust-2", name: "West Auto", revenue: 25, orders: 1 },
      ],
      statusCounts: { completed: 1, open: 1 },
    });
  });
});
