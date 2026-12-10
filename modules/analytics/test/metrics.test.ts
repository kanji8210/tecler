import { describe, expect, it } from "vitest";
import {
  abcClasses, addDays, analyzeProducts, croston, dailySeries, ets, forecastDemand, seasonalMean, suggestReorder, tsb,
  weeklyTotals, xyzClass, type DayRow, type ProductInputRow,
} from "../src/index";

const TODAY = "2026-12-10";

/** A steady seller with a weekly pattern: busy weekends. */
function steady(days: number, base = 10): DayRow[] {
  return Array.from({ length: days }, (_, i) => {
    const day = addDays(TODAY, -(days - 1) + i);
    const dow = new Date(`${day}T00:00:00Z`).getUTCDay();
    const units = base + (dow === 6 || dow === 0 ? 6 : 0);
    return { day, units, revenue: units * 100, cost: units * 70 };
  });
}

const product = (over: Partial<ProductInputRow>): ProductInputRow => ({
  productId: "p", name: "Unga 2kg", unit: "pc", unitPrice: 100, costPrice: 70, reorderLevel: null,
  createdDay: "2026-01-01", onHand: 50, onHand90DaysAgo: 50, days: [], rule: null, ...over,
});

describe("dates and series", () => {
  it("fills days without sales with zeros", () => {
    const s = dailySeries([{ day: "2026-12-08", units: 3, revenue: 0, cost: 0 }], "2026-12-07", "2026-12-10");
    expect(s).toEqual([0, 3, 0, 0]);
  });
  it("sums whole weeks counting back from today", () => {
    expect(weeklyTotals(Array(21).fill(1), 12)).toEqual([7, 7, 7]);
  });
});

describe("grades", () => {
  it("grades the items making 80% of revenue as A", () => {
    const g = abcClasses(new Map([["a", 700], ["b", 200], ["c", 60], ["d", 40], ["e", 0]]));
    expect(Object.fromEntries(g)).toEqual({ a: "A", b: "A", c: "B", d: "C", e: "C" });
  });
  it("grades steady demand X and erratic demand Z", () => {
    expect(xyzClass([70, 72, 68, 71, 69, 70, 73, 70])).toBe("X");
    expect(xyzClass([0, 50, 0, 0, 120, 0, 5, 0])).toBe("Z");
    expect(xyzClass([1, 2, 3])).toBeNull();
  });
});

describe("forecasting", () => {
  it("needs 8 weeks of history", () => {
    expect(forecastDemand(Array(55).fill(5))).toBeNull();
  });

  it("picks a seasonal model for a steady weekly seller and gets the week right", () => {
    const y = dailySeries(steady(120), addDays(TODAY, -119), TODAY);
    const f = forecastDemand(y)!;
    expect(["ets", "seasonal_mean"]).toContain(f.model);
    // 5 weekdays × 10 + 2 weekend days × 16 = 82 a week.
    expect(f.nextWeek.mid).toBeCloseTo(82, 0);
    expect(f.nextWeek.low).toBeLessThanOrEqual(f.nextWeek.mid);
    expect(f.daily).toHaveLength(14);
  });

  it("uses an intermittent-demand model for slow, patchy items", () => {
    const y = Array.from({ length: 90 }, (_, i) => (i % 9 === 0 ? 3 : i % 13 === 0 ? 1 : 0));
    const f = forecastDemand(y)!;
    expect(["croston", "tsb", "seasonal_mean"]).toContain(f.model);
    expect(f.nextWeek.mid).toBeGreaterThan(0);
    expect(f.nextWeek.mid).toBeLessThan(5);
  });

  it("never forecasts negative demand", () => {
    const y = [...Array(80).fill(20), ...Array(20).fill(0)];
    for (const m of [seasonalMean, ets, croston, tsb]) expect(Math.min(...m(y, 14))).toBeGreaterThanOrEqual(0);
  });

  it("lets TSB fade out an item that stopped selling", () => {
    const y = [...Array(60).fill(2), ...Array(40).fill(0)];
    expect(tsb(y, 1)[0]!).toBeLessThan(croston(y, 1)[0]!);
  });
});

describe("reorder suggestions", () => {
  it("suggests ordering up to max once stock is at the min", () => {
    const s = suggestReorder({ today: TODAY, onHand: 8, perDay: 0, sigma: 0, rule: { minQty: 10, maxQty: 60, leadTimeDays: 3, supplier: "Unga Ltd" }, fallbackMin: null });
    expect(s).toMatchObject({ quantity: 52, orderBy: TODAY, reason: "below_min", supplier: "Unga Ltd" });
  });

  it("warns before stock reaches the reorder point, using the forecast", () => {
    // 14 a day, 7-day lead time: reorder point 98. 140 on hand → 3 days left to order.
    const s = suggestReorder({ today: TODAY, onHand: 140, perDay: 14, sigma: 0, rule: null, fallbackMin: null });
    expect(s).toMatchObject({ orderBy: addDays(TODAY, 3), reason: "forecast", quantity: 56 });
  });

  it("stays quiet when there is plenty of stock", () => {
    expect(suggestReorder({ today: TODAY, onHand: 500, perDay: 14, sigma: 2, rule: null, fallbackMin: null })).toBeNull();
    expect(suggestReorder({ today: TODAY, onHand: 5, perDay: 0, sigma: 0, rule: null, fallbackMin: null })).toBeNull();
  });
});

describe("product report", () => {
  it("computes velocity, margin, GMROI, sell-through and days of cover", () => {
    const [r] = analyzeProducts([product({ days: steady(120), onHand: 82, onHand90DaysAgo: 82 })], { today: TODAY, advanced: true });
    expect(r!.velocity28).toBeCloseTo(82 / 7, 1);
    expect(r!.grossMargin).toBeCloseTo(0.3, 5);
    // Gross profit 90 days ≈ 90 × 82/7 × 30 = 31,629; per year ÷ (82 × 70 stock) ≈ 22.
    expect(r!.gmroi!).toBeGreaterThan(20);
    expect(r!.gmroi!).toBeLessThan(24);
    expect(r!.daysOfCover).toBeCloseTo(7, 0);
    expect(r!.sellThrough30!).toBeGreaterThan(0.75);
    expect(r!.xyz).toBe("X");
    expect(r!.forecast).not.toBeNull();
    expect(r!.dead).toBeNull();
  });

  it("flags dead stock and hides costs it can't know", () => {
    const old = [{ day: addDays(TODAY, -100), units: 2, revenue: 200, cost: null }];
    const [r] = analyzeProducts([product({ days: old, costPrice: null })], { today: TODAY, advanced: false });
    expect(r!.dead).toBe(90);
    expect(r!.grossMargin).toBeNull();
    expect(r!.gmroi).toBeNull();
    expect(r!.forecast).toBeNull();
    expect(r!.suggestion).toBeNull();
  });

  it("does not call a new product dead", () => {
    const [r] = analyzeProducts([product({ createdDay: addDays(TODAY, -10) })], { today: TODAY, advanced: false });
    expect(r!.dead).toBeNull();
  });
});
