import { describe, expect, it } from "vitest";
import { cashTender, stillDue } from "./index";

describe("cashTender", () => {
  it("takes the exact amount with no change", () => {
    expect(cashTender(479, 479)).toEqual({ amount: 479, change: 0, short: 0 });
  });
  it("gives change for cash above the amount, and only counts the amount due", () => {
    expect(cashTender(479, 500)).toEqual({ amount: 479, change: 21, short: 0 });
  });
  it("says how much is missing when the cash is below the amount", () => {
    expect(cashTender(479, 400)).toEqual({ amount: 400, change: 0, short: 79 });
  });
  it("keeps cents exact", () => {
    expect(cashTender(180.55, 200)).toEqual({ amount: 180.55, change: 19.45, short: 0 });
  });
});

describe("stillDue", () => {
  it("is nothing once mixed payments add up to the total", () => {
    expect(stillDue(479, [{ amount: 100 }, { amount: 189 }])).toBe(190);
    expect(stillDue(479, [{ amount: 100 }, { amount: 189 }, { amount: 190 }])).toBe(0);
  });
  it("isn't thrown off by adding cents", () => {
    expect(stillDue(0.3, [{ amount: 0.1 }, { amount: 0.2 }])).toBe(0);
  });
});
