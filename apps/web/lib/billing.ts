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

/** The same day `n` months later, as YYYY-MM-DD in Nairobi. The 31st becomes the last day of a shorter month. */
function addMonths(from: Date, n: number): string {
  const [y, m, d] = dateField(from).split("-").map(Number) as [number, number, number];
  const lastDay = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, lastDay))).toISOString().slice(0, 10);
}

/** When the month a shop pays for next begins: after the time it already has, or now if that has run out. */
const nextStart = (s: BillingState, now: Date) => (s.kind === "due" ? now : s.until);

export const nextPaidUntil = (s: BillingState, now = new Date()): string => addMonths(nextStart(s, now), 1);

/** What a shop pays a month, in KSh. */
export const MONTHLY_PRICE = 10_000;
export const BACKUP_MONTHLY_PRICE = 12_000;

export interface Discount {
  code: string;
  percentOff: number | null;
  amountOff: number | null;
  /** Months that start before this are discounted. Empty means always. */
  endsAt: Date | null;
}

/** "20% off" or "KSh 2,000 off". */
export const discountText = (d: Pick<Discount, "percentOff" | "amountOff">) =>
  d.percentOff !== null ? `${d.percentOff}% off` : `${ksh(d.amountOff ?? 0)} off`;

export const ksh = (n: number) => `KSh ${n.toLocaleString("en-KE")}`;

/** The end of a discount that covers a shop's next `months` months, or null for one without an end. */
export function discountEnd(s: BillingState, months: number | null, now = new Date()): Date | null {
  return months === null ? null : endOfDay(addMonths(nextStart(s, now), months));
}

/** The month's price before any discount. */
export const planPrice = (backup: boolean) => (backup ? BACKUP_MONTHLY_PRICE : MONTHLY_PRICE);

/** The next month's price, and the discount in it if it still applies. */
export function nextPrice(s: BillingState, discount: Discount | null, now = new Date(), backup = false): { price: number; discount: Discount | null } {
  // Counting by calendar month can start the first full-price month a few days early (31 Jan, 28 Feb, 28 Mar).
  const start = nextStart(s, now).getTime() + 4 * DAY;
  const full = planPrice(backup);
  if (!discount || (discount.endsAt && start >= discount.endsAt.getTime())) return { price: full, discount: null };
  const off = discount.percentOff !== null ? Math.round((full * discount.percentOff) / 100) : (discount.amountOff ?? 0);
  return { price: Math.max(0, full - off), discount };
}
