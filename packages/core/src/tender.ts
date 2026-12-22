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
