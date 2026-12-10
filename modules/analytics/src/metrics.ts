/**
 * Per-product performance metrics, modelled on Shopify's product analytics
 * (sell-through, days of inventory remaining, ABC) and Odoo's replenishment rules.
 * Pure functions: the server code feeds them daily series from the sales ledger.
 */

export type Abc = "A" | "B" | "C";
export type Xyz = "X" | "Y" | "Z";

/** A ≈ top 80% of revenue, B the next 15%, C the rest (and anything with no sales). */
export function abcClasses(items: { id: string; revenue: number }[]): Map<string, Abc> {
  const total = items.reduce((s, i) => s + Math.max(0, i.revenue), 0);
  const out = new Map<string, Abc>();
  let running = 0;
  for (const i of [...items].sort((a, b) => b.revenue - a.revenue)) {
    if (total <= 0 || i.revenue <= 0) {
      out.set(i.id, "C");
      continue;
    }
    // Classify by where the item starts, so the item that crosses 80% is still an A.
    const before = running / total;
    running += i.revenue;
    out.set(i.id, before < 0.8 ? "A" : before < 0.95 ? "B" : "C");
  }
  return out;
}

/** How steady demand is, from the coefficient of variation of weekly units. */
export function xyzClass(daily: number[]): Xyz {
  const weeks: number[] = [];
  for (let end = daily.length; end - 7 >= 0; end -= 7) weeks.push(daily.slice(end - 7, end).reduce((s, v) => s + v, 0));
  const m = weeks.reduce((s, v) => s + v, 0) / (weeks.length || 1);
  if (weeks.length < 2 || m <= 0) return "Z";
  const sd = Math.sqrt(weeks.reduce((s, v) => s + (v - m) ** 2, 0) / weeks.length);
  const cv = sd / m;
  return cv < 0.5 ? "X" : cv < 1 ? "Y" : "Z";
}

/** Units sold ÷ (units sold + units still in stock). */
export function sellThrough(sold: number, onHand: number): number | null {
  const denom = sold + Math.max(0, onHand);
  return denom > 0 ? sold / denom : null;
}

/** Days until stock runs out at the given daily rate. Null when nothing is selling. */
export function daysOfCover(onHand: number, dailyRate: number): number | null {
  if (onHand <= 0) return 0;
  return dailyRate > 0 ? onHand / dailyRate : null;
}

/**
 * Gross margin return on inventory, annualised: gross profit over the period ÷ average
 * stock value at cost, scaled to a year. Above 1 means the item earns more than it ties up.
 */
export function gmroi(grossProfit: number, avgStockCost: number, periodDays: number): number | null {
  if (avgStockCost <= 0 || periodDays <= 0) return null;
  return (grossProfit / avgStockCost) * (365 / periodDays);
}

/**
 * Daily closing stock for the last `days` days, worked backwards from today's stock and
 * each day's net movement (receipts minus sales and so on), oldest first.
 */
export function stockHistory(onHandNow: number, dailyNetMovement: number[]): number[] {
  const out = new Array<number>(dailyNetMovement.length);
  let level = onHandNow;
  for (let i = dailyNetMovement.length - 1; i >= 0; i--) {
    out[i] = level;
    level -= dailyNetMovement[i]!;
  }
  return out;
}

export interface ReorderRule {
  minQty: number | null;
  maxQty: number | null;
  leadTimeDays: number;
  /** How many days of sales one order should cover (Odoo's horizon). */
  coverDays: number;
}

export interface ReorderSuggestion {
  min: number;
  max: number;
  /** True when stock is at or below the minimum. */
  due: boolean;
  /** Units to order to bring stock back up to the maximum. */
  quantity: number;
  /** Days from today until stock reaches the minimum (0 = order now). Null when nothing sells. */
  orderInDays: number | null;
  /** Where min and max came from. */
  source: "rule" | "forecast";
}

/** Service level used for safety stock (z for 95%). */
const Z_95 = 1.645;

/**
 * Odoo-style min/max reorder suggestion. With no rule, min = expected demand over the
 * lead time + safety stock, and max = min + demand over the cover period.
 */
export function suggestReorder(
  onHand: number,
  dailyDemand: number,
  dailyRmse: number,
  rule: ReorderRule,
): ReorderSuggestion {
  const lead = Math.max(0, rule.leadTimeDays);
  const safety = Z_95 * dailyRmse * Math.sqrt(Math.max(1, lead));
  const computedMin = Math.ceil(dailyDemand * lead + safety);
  const min = rule.minQty ?? computedMin;
  const max = Math.max(min, rule.maxQty ?? Math.ceil(min + dailyDemand * Math.max(1, rule.coverDays)));
  const source = rule.minQty != null || rule.maxQty != null ? "rule" : "forecast";
  const due = (min > 0 || dailyDemand > 0) && onHand <= min;
  const orderInDays = due ? 0 : dailyDemand > 0 ? Math.floor((onHand - min) / dailyDemand) : null;
  return { min, max, due, quantity: due ? Math.max(0, Math.ceil(max - onHand)) : 0, orderInDays, source };
}
