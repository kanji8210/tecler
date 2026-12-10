import { describe, expect, it } from "vitest";
import {
  abcClasses, adida, classifyDemand, crostonSBA, daysOfCover, demandRange, forecastDemand, gmroi, hasFeature,
  holtWinters, reorderRuleInput, sellThrough, seasonalNaive, stockHistory, suggestReorder, tsb, xyzClass,
} from "../src/index";

// Deterministic pseudo-random numbers so tests never flake.
function rng(seed: number) {
  return () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
}

describe("forecasting", () => {
  const weekly = [10, 12, 11, 13, 20, 30, 8]; // busy weekend, quiet Sunday
  const r = rng(7);
  const seasonal = Array.from({ length: 112 }, (_, i) => weekly[i % 7]! + Math.round((r() - 0.5) * 4));

  it("classifies steady, intermittent and lumpy demand", () => {
    expect(classifyDemand(seasonal)).toBe("smooth");
    const slow = Array.from({ length: 90 }, (_, i) => (i % 4 === 0 ? 2 : 0));
    expect(classifyDemand(slow)).toBe("intermittent");
    const lumpy = Array.from({ length: 90 }, (_, i) => (i % 5 === 0 ? (i % 3 === 0 ? 40 : 1) : 0));
    expect(classifyDemand(lumpy)).toBe("lumpy");
  });

  it("picks a weekly model for a weekly pattern and beats the 28-day average", () => {
    const f = forecastDemand(seasonal, 14)!;
    expect(["HoltWinters", "SeasonalNaive"]).toContain(f.model);
    expect(f.relativeMae).toBeLessThan(0.8);
    expect(f.daily).toHaveLength(14);
    // Saturday (index 5 of the cycle) should be the biggest day.
    const sat = f.daily[(5 - (112 % 7) + 7) % 7]!;
    expect(sat).toBeGreaterThan(Math.max(...f.daily.filter((_, i) => i !== (5 - (112 % 7) + 7) % 7)) - 0.5);
    const range = demandRange(f, 7);
    expect(range.low).toBeLessThan(range.mid);
    expect(range.mid).toBeGreaterThan(90);
    expect(range.mid).toBeLessThan(120);
  });

  it("uses an intermittent model for slow movers", () => {
    const slow = Array.from({ length: 90 }, (_, i) => (i % 4 === 0 ? 2 : 0));
    const f = forecastDemand(slow)!;
    expect(f.demandClass).toBe("intermittent");
    expect(["WindowAverage", "CrostonSBA", "TSB", "ADIDA"]).toContain(f.model);
    expect(f.daily[0]).toBeGreaterThan(0.3);
    expect(f.daily[0]).toBeLessThan(0.7);
  });

  it("needs four weeks of history after the first sale", () => {
    expect(forecastDemand([...new Array(200).fill(0), ...new Array(20).fill(3)])).toBeNull();
    expect(forecastDemand(new Array(28).fill(3))).not.toBeNull();
    expect(forecastDemand(new Array(60).fill(0))).toBeNull();
  });

  it("intermittent models give sensible rates", () => {
    const y = Array.from({ length: 80 }, (_, i) => (i % 5 === 0 ? 5 : 0)); // 1 a day on average
    for (const m of [crostonSBA, tsb, adida]) {
      const v = m(y, 1)[0]!;
      expect(v).toBeGreaterThan(0.7);
      expect(v).toBeLessThan(1.3);
    }
    // TSB fades a product that stopped selling; Croston does not.
    const stopped = [...y, ...new Array(40).fill(0)];
    expect(tsb(stopped, 1)[0]!).toBeLessThan(crostonSBA(stopped, 1)[0]! / 2);
    expect(seasonalNaive([1, 2, 3, 4, 5, 6, 7], 8)).toEqual([1, 2, 3, 4, 5, 6, 7, 1]);
    expect(holtWinters(new Array(30).fill(4), 3).every((v) => Math.abs(v - 4) < 0.01)).toBe(true);
  });
});

describe("product metrics", () => {
  it("grades ABC by share of revenue", () => {
    const c = abcClasses([
      { id: "sugar", revenue: 700 }, { id: "unga", revenue: 200 }, { id: "salt", revenue: 60 },
      { id: "matches", revenue: 40 }, { id: "dust", revenue: 0 },
    ]);
    expect(Object.fromEntries(c)).toEqual({ sugar: "A", unga: "A", salt: "B", matches: "C", dust: "C" });
  });

  it("grades XYZ by how steady weekly sales are", () => {
    expect(xyzClass(new Array(28).fill(5))).toBe("X");
    expect(xyzClass([...new Array(21).fill(0), ...new Array(7).fill(5)])).toBe("Z");
  });

  it("computes sell-through, days of cover, GMROI and past stock", () => {
    expect(sellThrough(30, 70)).toBeCloseTo(0.3);
    expect(daysOfCover(20, 4)).toBe(5);
    expect(daysOfCover(20, 0)).toBeNull();
    expect(gmroi(1000, 5000, 365)).toBeCloseTo(0.2);
    expect(gmroi(1000, 5000, 30)).toBeCloseTo(2.433, 2);
    // Received 50 two days ago, sold 5 yesterday and 3 today, 42 now.
    expect(stockHistory(42, [50, -5, -3])).toEqual([50, 45, 42]);
  });

  it("suggests Odoo-style reorders", () => {
    const fromForecast = suggestReorder(10, 4, 1, { minQty: null, maxQty: null, leadTimeDays: 3, coverDays: 7 });
    expect(fromForecast).toMatchObject({ min: 15, max: 43, due: true, quantity: 33, orderInDays: 0, source: "forecast" });
    const later = suggestReorder(40, 4, 1, { minQty: 12, maxQty: 60, leadTimeDays: 3, coverDays: 7 });
    expect(later).toMatchObject({ due: false, quantity: 0, orderInDays: 7, source: "rule" });
    expect(suggestReorder(5, 0, 0, { minQty: null, maxQty: null, leadTimeDays: 3, coverDays: 7 }).due).toBe(false);
  });

  it("validates rules and gates features by plan", () => {
    const ok = reorderRuleInput.safeParse({ productId: crypto.randomUUID(), branchId: crypto.randomUUID(), minQty: "", maxQty: "20", leadTimeDays: "2", coverDays: "10" });
    expect(ok.success && ok.data.minQty).toBe(null);
    const bad = reorderRuleInput.safeParse({ productId: crypto.randomUUID(), branchId: crypto.randomUUID(), minQty: 30, maxQty: 20 });
    expect(bad.success).toBe(false);
    expect(hasFeature("duka", "performance")).toBe(true);
    expect(hasFeature("duka", "forecasts")).toBe(true); // open on every plan for now
    expect(hasFeature("biashara", "reorder")).toBe(true);
  });
});
