import { describe, expect, it } from "vitest";
import { billingState, dateField, discountEnd, endOfDay, needsReminder, nextPaidUntil, nextPrice } from "./billing";

const now = new Date("2027-01-10T09:00:00+03:00");
const at = (day: string) => new Date(`${day}T09:00:00+03:00`);

describe("billing", () => {
  it("reminds near the end of a trial, not at the start", () => {
    const fresh = billingState({ trialEndsAt: at("2027-01-24"), paidUntil: null }, now);
    expect(fresh).toMatchObject({ kind: "trial", daysLeft: 14 });
    expect(needsReminder(fresh)).toBe(false);
    expect(needsReminder(billingState({ trialEndsAt: at("2027-01-15"), paidUntil: null }, now))).toBe(true);
  });

  it("is due once the trial or the paid time is over", () => {
    expect(billingState({ trialEndsAt: at("2027-01-09"), paidUntil: null }, now)).toMatchObject({ kind: "due", paidBefore: false });
    expect(billingState({ trialEndsAt: at("2026-11-01"), paidUntil: at("2027-01-09") }, now)).toMatchObject({ kind: "due", paidBefore: true });
    expect(billingState({ trialEndsAt: at("2026-11-01"), paidUntil: at("2027-02-09") }, now)).toMatchObject({ kind: "paid", daysLeft: 30 });
  });

  it("keeps the days left when a shop pays early, and starts today when it pays late", () => {
    expect(nextPaidUntil(billingState({ trialEndsAt: at("2027-01-20"), paidUntil: null }, now), now)).toBe("2027-02-20");
    expect(nextPaidUntil(billingState({ trialEndsAt: at("2026-12-01"), paidUntil: null }, now), now)).toBe("2027-02-10");
    expect(nextPaidUntil(billingState({ trialEndsAt: at("2027-01-31"), paidUntil: null }, now), now)).toBe("2027-02-28");
  });

  it("covers the whole last day in Nairobi and refuses dates that don't exist", () => {
    expect(endOfDay("2027-02-28")?.toISOString()).toBe("2027-02-28T20:59:59.000Z");
    expect(dateField(endOfDay("2027-02-28")!)).toBe("2027-02-28");
    expect(endOfDay("2027-02-30")).toBeNull();
    expect(endOfDay("soon")).toBeNull();
  });

  it("discounts exactly the months a coupon covers, from any day of the month", () => {
    for (const day of ["2027-01-20", "2027-01-31"]) {
      const trial = billingState({ trialEndsAt: at(day), paidUntil: null }, now);
      const coupon = { code: "X", percentOff: 20, amountOff: null, endsAt: discountEnd(trial, 3, now) };
      let state = trial;
      const prices: number[] = [];
      for (let i = 0; i < 5; i++) {
        prices.push(nextPrice(state, coupon, now).price);
        state = billingState({ trialEndsAt: at(day), paidUntil: endOfDay(nextPaidUntil(state, now)) }, now);
      }
      expect(prices).toEqual([8000, 8000, 8000, 10000, 10000]);
    }
  });

  it("takes an amount off for good, never below zero", () => {
    const trial = billingState({ trialEndsAt: at("2027-01-20"), paidUntil: null }, now);
    expect(nextPrice(trial, { code: "X", percentOff: null, amountOff: 1500, endsAt: null }, now).price).toBe(8500);
    expect(nextPrice(trial, { code: "X", percentOff: null, amountOff: 99999, endsAt: null }, now).price).toBe(0);
    expect(nextPrice(trial, null, now).price).toBe(10000);
    expect(nextPrice(trial, null, now, true).price).toBe(12000);
    expect(nextPrice(trial, { code: "X", percentOff: 20, amountOff: null, endsAt: null }, now, true).price).toBe(9600);
  });
});
