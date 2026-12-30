import { describe, expect, it } from "vitest";
import { addPayment, cashTender, stillDue } from "./index";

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

describe("addPayment", () => {
  it("joins cash given in two goes, with its change", () => {
    const first = addPayment([], { method: "cash", amount: 100, change: 0 });
    expect(addPayment(first, { method: "cash", amount: 249, change: 51 })).toEqual([{ method: "cash", amount: 349, change: 51 }]);
  });
  it("keeps every M-Pesa and card payment on its own, since each has its own code", () => {
    const list = addPayment([{ method: "mpesa", amount: 100 }], { method: "mpesa", amount: 50 });
    expect(list).toEqual([{ method: "mpesa", amount: 100 }, { method: "mpesa", amount: 50 }]);
  });
});
