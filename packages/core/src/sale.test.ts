import { describe, expect, it } from "vitest";
import { computeSaleTotals, splitInclusive } from "./index";

describe("splitInclusive", () => {
  it("splits a 16% VAT-inclusive price", () => {
    expect(splitInclusive(116, "B")).toEqual({ taxable: 100, tax: 16, total: 116 });
  });
  it("charges no tax on exempt items", () => {
    expect(splitInclusive(250, "A")).toEqual({ taxable: 250, tax: 0, total: 250 });
  });
});

describe("computeSaleTotals", () => {
  it("ties line totals to header totals across tax types", () => {
    const totals = computeSaleTotals([
      { itemCode: "KE1", classCode: "50161800", name: "Sugar 2kg", unitPrice: 349, quantity: 2, taxType: "B" },
      { itemCode: "KE2", classCode: "50202300", name: "Milk 500ml", unitPrice: 65, quantity: 3, taxType: "A" },
      { itemCode: "KE3", classCode: "15101500", name: "Petrol", unitPrice: 180.5, quantity: 1, taxType: "E" },
    ]);
    const sumLines = totals.lines.reduce((s, l) => s + l.total, 0);
    expect(totals.total).toBeCloseTo(sumLines, 2);
    expect(totals.total).toBe(1073.5);
    expect(totals.buckets.A.tax).toBe(0);
    expect(totals.totalTaxable + totals.totalTax).toBeCloseTo(totals.total, 2);
  });
});
