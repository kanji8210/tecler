/**
 * Per-product performance, in the style of Shopify's product analytics and Odoo's
 * replenishment report. Pure functions: the server gathers the rows, these do the maths,
 * so the same code can run in tests, on the server or later in a background job.
 */
import { forecastDemand, MIN_HISTORY_DAYS, std, type Forecast } from "./forecast";

export type Abc = "A" | "B" | "C";
export type Xyz = "X" | "Y" | "Z";

/** Days of history the analytics look at. */
export const HISTORY_DAYS = 182;

export interface DayRow {
  day: string; // YYYY-MM-DD
  units: number;
  revenue: number;
  cost: number | null;
}

export interface ReorderRule {
  minQty: number | null;
  maxQty: number | null;
  leadTimeDays: number;
  supplier: string | null;
}

export interface ProductInputRow {
  productId: string;
  name: string;
  unit: string;
  unitPrice: number;
  costPrice: number | null;
  /** The product's own "alert me below" level; used as the min when there is no rule. */
  reorderLevel: number | null;
  createdDay: string;
  onHand: number;
  /** On hand 90 days ago, for average stock value. */
  onHand90DaysAgo: number;
  days: DayRow[];
  rule: ReorderRule | null;
}

export interface Suggestion {
  quantity: number;
  /** Order by this day to avoid running out; today or earlier means now. */
  orderBy: string;
  reorderPoint: number;
  leadTimeDays: number;
  supplier: string | null;
  reason: "below_min" | "forecast";
}

export interface ProductPerformance {
  productId: string;
  name: string;
  unit: string;
  unitPrice: number;
  onHand: number;
  /** Units per day over the last 7 and 28 days. */
  velocity7: number;
  velocity28: number;
  /** velocity7 compared with velocity28: +0.25 means selling 25% faster this week. */
  trend: number | null;
  units30: number;
  revenue30: number;
  revenue90: number;
  /** (revenue − cost) ÷ revenue over 90 days. Null when the cost price is unknown. */
  grossMargin: number | null;
  grossProfit90: number | null;
  /** Gross profit per year ÷ average stock value at cost. Null without cost or stock. */
  gmroi: number | null;
  avgStockValue: number | null;
  /** Sold ÷ (sold + in stock), last 30 days. */
  sellThrough30: number | null;
  /** Days until stock runs out at the forecast or recent rate. Null when it is not selling. */
  daysOfCover: number | null;
  lastSoldDay: string | null;
  daysSinceSale: number | null;
  /** On the shelf with no sale for 60 or 90+ days. */
  dead: 60 | 90 | null;
  abc: Abc;
  xyz: Xyz | null;
  /** Daily units for the last 56 days, oldest first, for sparklines. */
  recent: number[];
  historyDays: number;
  forecast: Forecast | null;
  suggestion: Suggestion | null;
  rule: ReorderRule | null;
}

// ---- dates -------------------------------------------------------------

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** Today's date in Nairobi. */
export function nairobiToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Nairobi", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Daily unit series from `from` to `to` inclusive, with zeros on days without sales. */
export function dailySeries(days: DayRow[], from: string, to: string): number[] {
  const n = daysBetween(from, to) + 1;
  const out = Array<number>(Math.max(0, n)).fill(0);
  for (const d of days) {
    const i = daysBetween(from, d.day);
    if (i >= 0 && i < n) out[i] = (out[i] ?? 0) + d.units;
  }
  return out;
}

// ---- grades ------------------------------------------------------------

/** ABC by revenue: A = items making the top 80%, B = the next 15%, C = the rest. */
export function abcClasses(revenue: Map<string, number>): Map<string, Abc> {
  const sorted = [...revenue.entries()].sort((a, b) => b[1] - a[1]);
  const total = sorted.reduce((s, [, r]) => s + Math.max(0, r), 0);
  const out = new Map<string, Abc>();
  let cum = 0;
  for (const [id, r] of sorted) {
    if (total <= 0 || r <= 0) {
      out.set(id, "C");
      continue;
    }
    // Grade by the share reached before this item, so the item that crosses 80% is still an A.
    const before = cum / total;
    out.set(id, before < 0.8 ? "A" : before < 0.95 ? "B" : "C");
    cum += r;
  }
  return out;
}

/** XYZ by how steady weekly demand is (coefficient of variation): X < 0.5, Y < 1, Z otherwise. */
export function xyzClass(weekly: number[]): Xyz | null {
  if (weekly.length < 8) return null;
  const m = weekly.reduce((a, b) => a + b, 0) / weekly.length;
  if (m <= 0) return "Z";
  const cv = std(weekly) / m;
  return cv < 0.5 ? "X" : cv < 1 ? "Y" : "Z";
}

/** Sum a daily series into whole weeks, counting back from the last day. */
export function weeklyTotals(daily: number[], weeks = 12): number[] {
  const out: number[] = [];
  for (let w = 0; w < weeks; w++) {
    const end = daily.length - w * 7;
    if (end - 7 < 0) break;
    out.unshift(daily.slice(end - 7, end).reduce((a, b) => a + b, 0));
  }
  return out;
}

// ---- reorder -----------------------------------------------------------

/** z for a 95% service level. */
const Z95 = 1.645;

/**
 * Odoo-style min/max with a forecast: reorder point = demand over the lead time + safety stock,
 * never below the min. Suggest ordering up to the max (or a week past the reorder point).
 */
export function suggestReorder(opts: {
  today: string;
  onHand: number;
  perDay: number;
  sigma: number;
  rule: ReorderRule | null;
  fallbackMin: number | null;
}): Suggestion | null {
  const { today, onHand, perDay, sigma, rule } = opts;
  const lead = rule?.leadTimeDays ?? 7;
  const min = rule?.minQty ?? opts.fallbackMin;
  if (perDay <= 0 && min == null) return null;

  const safety = Z95 * sigma * Math.sqrt(lead);
  const reorderPoint = Math.max(min ?? 0, perDay * lead + safety);
  // Day stock would fall to the reorder point, i.e. the last day to order.
  const daysLeft = perDay > 0 ? Math.floor((onHand - reorderPoint) / perDay) : onHand <= reorderPoint ? 0 : Infinity;
  if (daysLeft > 3) return null;

  const target = rule?.maxQty != null ? Math.max(rule.maxQty, reorderPoint) : reorderPoint + perDay * 7;
  const quantity = Math.ceil(target - onHand);
  if (quantity <= 0) return null;
  return {
    quantity,
    orderBy: addDays(today, Math.max(0, daysLeft)),
    reorderPoint: Math.round(reorderPoint * 10) / 10,
    leadTimeDays: lead,
    supplier: rule?.supplier ?? null,
    reason: min != null && onHand <= min ? "below_min" : "forecast",
  };
}

// ---- the whole report --------------------------------------------------

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export interface AnalyzeOptions {
  today: string;
  /** Forecasts, XYZ grades and reorder suggestions (Biashara plan and up). */
  advanced: boolean;
}

/** Turn raw rows into the per-product report. ABC is graded across the products given. */
export function analyzeProducts(items: ProductInputRow[], opts: AnalyzeOptions): ProductPerformance[] {
  const { today } = opts;
  const from = addDays(today, -(HISTORY_DAYS - 1));
  const sumSince = (days: DayRow[], n: number, pick: (d: DayRow) => number) =>
    sum(days.filter((d) => d.day > addDays(today, -n)).map(pick));

  const abc = abcClasses(new Map(items.map((p) => [p.productId, sumSince(p.days, 90, (d) => d.revenue)])));

  return items.map((p) => {
    const series = dailySeries(p.days, from, today);
    const sold = p.days.filter((d) => d.units > 0).map((d) => d.day).sort();
    const firstSold = sold[0] ?? null;
    const lastSoldDay = sold[sold.length - 1] ?? null;
    // History counts from the first sale, so a new product isn't judged on empty months.
    const historyDays = firstSold ? daysBetween(firstSold, today) + 1 : 0;
    const history = historyDays > 0 ? series.slice(-Math.min(historyDays, series.length)) : [];

    const units7 = sumSince(p.days, 7, (d) => d.units);
    const units28 = sumSince(p.days, 28, (d) => d.units);
    const units30 = sumSince(p.days, 30, (d) => d.units);
    const velocity7 = units7 / 7;
    const velocity28 = units28 / 28;

    const revenue90 = sumSince(p.days, 90, (d) => d.revenue);
    // Cost at today's cost price: sale lines don't record the cost at the time of sale yet.
    const cost90 = p.costPrice == null ? null : sumSince(p.days, 90, (d) => d.units) * p.costPrice;
    const grossProfit90 = cost90 == null ? null : revenue90 - cost90;
    const grossMargin = grossProfit90 == null || revenue90 <= 0 ? null : grossProfit90 / revenue90;
    const avgStockValue = p.costPrice == null ? null : ((Math.max(0, p.onHand) + Math.max(0, p.onHand90DaysAgo)) / 2) * p.costPrice;
    const gmroi = grossProfit90 == null || !avgStockValue ? null : (grossProfit90 * (365 / 90)) / avgStockValue;

    const sellThrough30 = units30 + Math.max(0, p.onHand) > 0 ? units30 / (units30 + Math.max(0, p.onHand)) : null;

    const daysSinceSale = lastSoldDay ? daysBetween(lastSoldDay, today) : null;
    const idle = daysSinceSale ?? daysBetween(p.createdDay, today);
    const dead = p.onHand > 0 ? (idle >= 90 ? 90 : idle >= 60 ? 60 : null) : null;

    const forecast = opts.advanced ? forecastDemand(history) : null;
    const perDay = forecast ? sum(forecast.daily) / forecast.daily.length : velocity28;
    const sigma = forecast ? forecast.sigma : std(series.slice(-28));
    const daysOfCover = perDay > 0 ? Math.max(0, p.onHand) / perDay : null;

    const xyz = opts.advanced && historyDays >= MIN_HISTORY_DAYS ? xyzClass(weeklyTotals(history)) : null;
    const suggestion = opts.advanced
      ? suggestReorder({ today, onHand: p.onHand, perDay, sigma, rule: p.rule, fallbackMin: p.reorderLevel })
      : null;

    return {
      productId: p.productId,
      name: p.name,
      unit: p.unit,
      unitPrice: p.unitPrice,
      onHand: p.onHand,
      velocity7,
      velocity28,
      trend: velocity28 > 0 ? velocity7 / velocity28 - 1 : null,
      units30,
      revenue30: sumSince(p.days, 30, (d) => d.revenue),
      revenue90,
      grossMargin,
      grossProfit90,
      gmroi,
      avgStockValue,
      sellThrough30,
      daysOfCover,
      lastSoldDay,
      daysSinceSale,
      dead,
      abc: abc.get(p.productId) ?? "C",
      xyz,
      recent: series.slice(-56),
      historyDays,
      forecast,
      suggestion,
      rule: p.rule,
    };
  });
}

/** The shop's own GMROI, to compare each product against instead of a global target. */
export function shopGmroi(rows: ProductPerformance[]): number | null {
  const gp = sum(rows.map((r) => r.grossProfit90 ?? 0));
  const stock = sum(rows.map((r) => (r.grossProfit90 == null ? 0 : r.avgStockValue ?? 0)));
  return stock > 0 ? (gp * (365 / 90)) / stock : null;
}
