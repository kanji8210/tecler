import { describe, expect, it } from "vitest";
import { basketTotal, dayTotals, plan, shelf, shopReducer, START, waiting, type Action } from "./shop";

const run = (...actions: Action[]) => actions.reduce(shopReducer, START);

describe("demo shop", () => {
  it("adds up what was scanned", () => {
    const s = run({ type: "scan", id: "unga" }, { type: "scan", id: "unga" }, { type: "scan", id: "milk" });
    expect(basketTotal(s.basket)).toBe(525);
  });

  it("keeps selling offline and hides those sales from the owner until they sync", () => {
    const off = run({ type: "connect", online: false }, { type: "sell", amount: 230, unga: 0 }, { type: "sell", amount: 65, unga: 0 });
    expect(waiting(off)).toHaveLength(2);
    expect(dayTotals(off).till.total - dayTotals(off).owner.total).toBe(295);
    expect(shopReducer(off, { type: "syncOne" })).toBe(off);

    const on = [{ type: "connect", online: true } as Action, { type: "syncOne" } as Action, { type: "syncOne" } as Action].reduce(shopReducer, off);
    expect(waiting(on)).toHaveLength(0);
    expect(dayTotals(on).owner).toEqual(dayTotals(on).till);
  });

  it("sends sales in order: a new one waits behind those still syncing", () => {
    const s = run({ type: "connect", online: false }, { type: "sell", amount: 1, unga: 0 }, { type: "connect", online: true }, { type: "sell", amount: 2, unga: 0 });
    expect(waiting(s).map((x) => x.amount)).toEqual([1, 2]);
  });

  it("counts a waiting sale off the shelf only once it has synced", () => {
    const off = run({ type: "connect", online: false }, { type: "sell", amount: 460, unga: 2 });
    expect(shelf(off)).toBe(shelf(START));
    expect(shelf([{ type: "connect", online: true } as Action, { type: "syncOne" } as Action].reduce(shopReducer, off))).toBe(shelf(START) - 2);
  });

  it("asks for a bigger, earlier order when unga sells faster", () => {
    const slow = plan(run({ type: "pace", pace: 4 })), fast = plan(run({ type: "pace", pace: 16 }));
    expect(fast.inDays).toBeLessThan(slow.inDays);
    expect(fast.quantity).toBeGreaterThan(slow.quantity);
    // Never planned to run out before the delivery.
    for (const p of [slow, fast]) expect(p.min).toBeGreaterThan(0);
  });
});
