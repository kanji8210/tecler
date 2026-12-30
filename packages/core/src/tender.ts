import { round2 } from "./tax";

export interface CashTender {
  /** The part of the sale the cash covers. Never more than what is due. */
  amount: number;
  /** Handed back to the customer. */
  change: number;
  /** Still to pay after this cash. */
  short: number;
}

/** Cash can be over what is due: the extra is change and never counts as paid. */
export function cashTender(due: number, received: number): CashTender {
  const amount = round2(Math.min(received, due));
  return { amount, change: round2(received - amount), short: round2(due - amount) };
}

/** What is left to pay on a sale once these payments are counted. */
export function stillDue(total: number, payments: { amount: number }[]): number {
  return round2(Math.max(0, total - payments.reduce((sum, p) => sum + p.amount, 0)));
}

/** Add a payment to a sale. Cash is one pile in the drawer, so more cash joins the cash already there. */
export function addPayment<T extends { method: string; amount: number; change?: number }>(payments: T[], next: T): T[] {
  const i = next.method === "cash" ? payments.findIndex((p) => p.method === "cash") : -1;
  if (i === -1) return [...payments, next];
  return payments.map((p, j) => (j === i ? { ...p, amount: round2(p.amount + next.amount), change: round2((p.change ?? 0) + (next.change ?? 0)) } : p));
}
