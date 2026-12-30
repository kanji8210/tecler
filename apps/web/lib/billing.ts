/** The free trial and what a shop has paid for. Nothing here stops a shop: the owner is reminded, and a platform admin follows up. */

export const TRIAL_DAYS = 14;
/** Owners see the reminder from this many days before their trial or paid time ends. */
export const REMIND_DAYS = 5;

const DAY = 24 * 3600 * 1000;

export interface Billing {
  trialEndsAt: Date;
  paidUntil: Date | null;
}

export type BillingState =
  /** On the free trial, or paid up. `daysLeft` counts today, so 1 means it ends within a day. */
  | { kind: "trial" | "paid"; until: Date; daysLeft: number }
  /** The trial or the paid time is over. `paidBefore` tells the two apart. */
  | { kind: "due"; since: Date; paidBefore: boolean };

export function billingState({ trialEndsAt, paidUntil }: Billing, now = new Date()): BillingState {
  // Someone who pays early still gets the rest of their trial.
  const paid = paidUntil !== null && paidUntil > trialEndsAt;
  const until = paid ? paidUntil : trialEndsAt;
  if (until <= now) return { kind: "due", since: until, paidBefore: paidUntil !== null };
  return { kind: paid ? "paid" : "trial", until, daysLeft: Math.ceil((until.getTime() - now.getTime()) / DAY) };
}

/** Whether the owner should see a reminder now. */
export const needsReminder = (s: BillingState) => s.kind === "due" || s.daysLeft <= REMIND_DAYS;

const EAT = "Africa/Nairobi";
export const billingDay = (d: Date) => d.toLocaleDateString("en-KE", { day: "numeric", month: "long", year: "numeric", timeZone: EAT });
/** YYYY-MM-DD in Nairobi, for a date field. */
export const dateField = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: EAT });

/** The last second of a YYYY-MM-DD day in Nairobi, or null if it isn't a real date. */
export function endOfDay(day: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const d = new Date(`${day}T23:59:59+03:00`);
  return !Number.isNaN(d.getTime()) && dateField(d) === day ? d : null;
}

/** A month after the time a shop already has, or after today if that has run out. The 31st becomes the last day of a shorter month. */
export function nextPaidUntil(s: BillingState, now = new Date()): string {
  const [y, m, d] = dateField(s.kind === "due" ? now : s.until).split("-").map(Number) as [number, number, number];
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d, lastDay))).toISOString().slice(0, 10);
}
