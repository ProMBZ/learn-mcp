import { describe, expect, it } from "vitest";
import { calculateThresholdTransition } from "../src/company-events";

describe("monthly sales threshold", () => {
  it("emits once on the first crossing", () => {
    expect(calculateThresholdTransition({
      previousTotal: 900,
      orderTotal: 150,
      threshold: 1000,
      alreadyReached: false,
    })).toEqual({ nextTotal: 1050, crossed: true });
  });

  it("accumulates in event order and crosses only on the first qualifying event", () => {
    let total = 0;
    let reached = false;
    const events = [300, 250, 500];
    const transitions = events.map((orderTotal) => {
      const next = calculateThresholdTransition({
        previousTotal: total,
        orderTotal,
        threshold: 1000,
        alreadyReached: reached,
      });
      total = next.nextTotal;
      reached = reached || next.crossed;
      return next;
    });
    expect(transitions.map((item) => item.crossed)).toEqual([false, false, true]);
    expect(total).toBe(1050);
  });

  it("does not emit below threshold or after the monthly notice has been sent", () => {
    expect(calculateThresholdTransition({
      previousTotal: 300,
      orderTotal: 100,
      threshold: 1000,
      alreadyReached: false,
    })).toEqual({ nextTotal: 400, crossed: false });
    expect(calculateThresholdTransition({
      previousTotal: 900,
      orderTotal: 150,
      threshold: 1000,
      alreadyReached: true,
    })).toEqual({ nextTotal: 1050, crossed: false });
  });
});
