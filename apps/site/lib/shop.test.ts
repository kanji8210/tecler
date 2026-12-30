import { describe, expect, it } from "vitest";
import { basketTotal, dayTotals, shopReducer, START, waiting, type Action } from "./shop";

const run = (...actions: Action[]) => actions.reduce(shopReducer, START);

describe("demo shop", () => {
  it("adds up what was scanned", () => {
    const s = run({ type: "scan", id: "unga" }, { type: "scan", id: "unga" }, { type: "scan", id: "milk" });
    expect(basketTotal(s.basket)).toBe(525);
  });

  it("keeps selling offline and hides those sales from the owner until they sync", () => {
    const off = run({ type: "connect", online: false }, { type: "sell", amount: 230 }, { type: "sell", amount: 65 });
    expect(waiting(off)).toHaveLength(2);
    expect(dayTotals(off).till.total - dayTotals(off).owner.total).toBe(295);
    expect(shopReducer(off, { type: "syncOne" })).toBe(off);

    const on = [{ type: "connect", online: true } as Action, { type: "syncOne" } as Action, { type: "syncOne" } as Action].reduce(shopReducer, off);
    expect(waiting(on)).toHaveLength(0);
    expect(dayTotals(on).owner).toEqual(dayTotals(on).till);
  });

  it("sends sales in order: a new one waits behind those still syncing", () => {
    const s = run({ type: "connect", online: false }, { type: "sell", amount: 1 }, { type: "connect", online: true }, { type: "sell", amount: 2 });
    expect(waiting(s).map((x) => x.amount)).toEqual([1, 2]);
  });
});
