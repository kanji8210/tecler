import { and, demandForecasts, eq, reorderRules, sql, type TenantTx } from "@tecler/db";
import { demandRange, forecastDemand, MIN_HISTORY_DAYS, type DemandClass, type ModelName } from "./forecast";
import {
  abcClasses, daysOfCover, gmroi, sellThrough, stockHistory, suggestReorder, xyzClass,
  type Abc, type ReorderSuggestion, type Xyz,
} from "./metrics";
import { reorderRuleInput, type ReorderRuleInput } from "./index";

/** Days of daily history loaded for metrics and forecasting. */
export const HISTORY_DAYS = 120;
/** A product with stock and no sale for this many days is dead stock. */
export const DEAD_AFTER_DAYS = 60;
const TZ = "Africa/Nairobi";

type Row = Record<string, unknown>;
/** Raw query rows: postgres-js returns an array, PGlite an object with `rows`. */
const rows = async <T extends Row>(tx: TenantTx, q: ReturnType<typeof sql>): Promise<T[]> => {
  const r = (await tx.execute(q)) as unknown;
  return (Array.isArray(r) ? r : (r as { rows: T[] }).rows) as T[];
};
const num = (v: unknown) => (v == null ? 0 : Number(v));
const numOrNull = (v: unknown) => (v == null ? null : Number(v));
const sum = (a: number[]) => a.reduce((s, v) => s + v, 0);

export interface ProductSeries {
  productId: string;
  name: string;
  unit: string;
  unitPrice: number;
  costPrice: number | null;
  reorderLevel: number | null;
  onHand: number;
  /** Units sold per day, oldest first, the last entry is today. Returns count as negative sales. */
  units: number[];
  /** Sales per day including VAT. */
  sales: number[];
  /** Sales per day excluding VAT, for margins. */
  taxable: number[];
  /** Net stock movement per day (receipts, sales, adjustments). */
  movement: number[];
  lastSoldAt: Date | null;
}

/** Daily units, sales and stock movements for every active product in one branch. */
export async function loadSeries(tx: TenantTx, branchId: string, days = HISTORY_DAYS): Promise<ProductSeries[]> {
  const today = sql.raw(`(now() at time zone '${TZ}')::date`);
  const start = sql`(${today} - ${days - 1}::int)`;
  const saleDay = sql.raw(`(s.sold_at at time zone '${TZ}')::date`);
  const moveDay = sql.raw(`(m.created_at at time zone '${TZ}')::date`);

  const products = await rows<{
    id: string; name: string; unit: string; unit_price: string; cost_price: string | null; reorder_level: string | null; on_hand: string | null; last_sold: Date | null;
  }>(tx, sql`
    select p.id, p.name, p.unit, p.unit_price, p.cost_price, p.reorder_level,
      (select sum(m.quantity) from inventory.stock_movements m where m.product_id = p.id and m.branch_id = ${branchId}::uuid) as on_hand,
      (select max(s.sold_at) from pos.sale_lines sl join pos.sales s on s.id = sl.sale_id
        where sl.product_id = p.id and s.branch_id = ${branchId}::uuid and s.status = 'completed') as last_sold
    from inventory.products p where p.active order by p.name`);

  const sold = await rows<{ product_id: string; d: number; units: string; sales: string; taxable: string }>(tx, sql`
    select sl.product_id, (${saleDay} - ${start})::int as d,
      sum(case when s.status = 'credit_note' then -sl.quantity else sl.quantity end) as units,
      sum(case when s.status = 'credit_note' then -sl.total else sl.total end) as sales,
      sum(case when s.status = 'credit_note' then -sl.taxable else sl.taxable end) as taxable
    from pos.sale_lines sl join pos.sales s on s.id = sl.sale_id
    where s.branch_id = ${branchId}::uuid and s.status <> 'void_draft' and sl.product_id is not null and ${saleDay} >= ${start}
    group by 1, 2`);

  const moved = await rows<{ product_id: string; d: number; qty: string }>(tx, sql`
    select m.product_id, (${moveDay} - ${start})::int as d, sum(m.quantity) as qty
    from inventory.stock_movements m
    where m.branch_id = ${branchId}::uuid and ${moveDay} >= ${start}
    group by 1, 2`);

  const byId = new Map<string, ProductSeries>();
  for (const p of products) {
    byId.set(p.id, {
      productId: p.id,
      name: p.name,
      unit: p.unit,
      unitPrice: num(p.unit_price),
      costPrice: numOrNull(p.cost_price),
      reorderLevel: numOrNull(p.reorder_level),
      onHand: num(p.on_hand),
      units: new Array<number>(days).fill(0),
      sales: new Array<number>(days).fill(0),
      taxable: new Array<number>(days).fill(0),
      movement: new Array<number>(days).fill(0),
      lastSoldAt: p.last_sold ? new Date(p.last_sold) : null,
    });
  }
  for (const r of sold) {
    const s = byId.get(r.product_id);
    if (!s || r.d < 0 || r.d >= days) continue;
    s.units[r.d] = num(r.units);
    s.sales[r.d] = num(r.sales);
    s.taxable[r.d] = num(r.taxable);
  }
  for (const r of moved) {
    const s = byId.get(r.product_id);
    if (s && r.d >= 0 && r.d < days) s.movement[r.d] = num(r.qty);
  }
  return [...byId.values()];
}

/** Rebuild the forecasts for one branch. Uses complete days only (up to yesterday). */
export async function refreshForecasts(tx: TenantTx, orgId: string, branchId: string, series?: ProductSeries[]) {
  const all = series ?? (await loadSeries(tx, branchId));
  let written = 0;
  for (const s of all) {
    const f = forecastDemand(s.units.slice(0, -1), 14);
    if (!f) {
      await tx.delete(demandForecasts).where(and(eq(demandForecasts.branchId, branchId), eq(demandForecasts.productId, s.productId)));
      continue;
    }
    const values = {
      orgId, branchId, productId: s.productId, model: f.model, demandClass: f.demandClass, daily: f.daily,
      mae: f.mae, rmse: f.rmse, relativeMae: Number.isFinite(f.relativeMae) ? f.relativeMae : null, historyDays: f.historyDays,
      computedAt: new Date(),
    };
    await tx
      .insert(demandForecasts)
      .values(values)
      .onConflictDoUpdate({ target: [demandForecasts.orgId, demandForecasts.branchId, demandForecasts.productId], set: values });
    written++;
  }
  return { products: all.length, forecasts: written, computedAt: new Date() };
}

/** When the branch's forecasts were last built, or null if never. */
export async function forecastsComputedAt(tx: TenantTx, branchId: string): Promise<Date | null> {
  const [r] = await rows<{ at: Date | null }>(tx, sql`select max(computed_at) as at from inventory.demand_forecasts where branch_id = ${branchId}::uuid`);
  return r?.at ? new Date(r.at) : null;
}

export interface StoredForecast {
  model: ModelName;
  demandClass: DemandClass;
  daily: number[];
  mae: number;
  rmse: number;
  relativeMae: number | null;
  historyDays: number;
  computedAt: Date;
}

export interface Performance {
  productId: string;
  name: string;
  unit: string;
  unitPrice: number;
  costPrice: number | null;
  onHand: number;
  /** Units sold in the last 7, 28 and `period` days (today included). */
  units7: number;
  units28: number;
  unitsPeriod: number;
  salesPeriod: number;
  grossProfit: number | null;
  marginPct: number | null;
  /** Change of the 7-day rate against the 28-day rate, e.g. 0.25 = selling 25% faster. */
  trend: number | null;
  /** Expected units per day: the forecast if there is one, else the 28-day average. */
  dailyRate: number;
  abc: Abc;
  xyz: Xyz;
  sellThrough30: number | null;
  daysOfCover: number | null;
  gmroi: number | null;
  stockValue: number | null;
  lastSoldAt: Date | null;
  daysSinceSale: number | null;
  dead: boolean;
  forecast: (StoredForecast & { next7: { low: number; mid: number; high: number }; confidence: "low" | "ok" }) | null;
  rule: { minQty: number | null; maxQty: number | null; leadTimeDays: number; coverDays: number; supplier: string | null } | null;
  reorder: ReorderSuggestion & { leadTimeDays: number; coverDays: number; supplier: string | null; estCost: number | null };
}

export interface PerformanceReport {
  branchId: string;
  period: number;
  rows: Performance[];
  totals: { sales: number; grossProfit: number | null; stockValue: number | null; deadStockValue: number | null; deadCount: number; reorderNow: number };
  matrix: Record<`${Abc}${Xyz}`, number>;
  forecastsAt: Date | null;
}

/** Per-product performance for one branch over the last `period` days. */
export async function buildPerformance(tx: TenantTx, branchId: string, period = 30, series?: ProductSeries[]): Promise<PerformanceReport> {
  const all = series ?? (await loadSeries(tx, branchId, Math.max(HISTORY_DAYS, period)));
  const forecasts = await tx.select().from(demandForecasts).where(eq(demandForecasts.branchId, branchId));
  const rules = await tx.select().from(reorderRules).where(eq(reorderRules.branchId, branchId));
  const fById = new Map(forecasts.map((f) => [f.productId, f]));
  const rById = new Map(rules.map((r) => [r.productId, r]));
  const last = <T>(a: T[], n: number) => a.slice(-n);
  const abc = abcClasses(all.map((s) => ({ id: s.productId, revenue: sum(last(s.sales, period)) })));
  const now = Date.now();

  const out: Performance[] = all.map((s) => {
    const units7 = sum(last(s.units, 7));
    const units28 = sum(last(s.units, 28));
    const unitsPeriod = sum(last(s.units, period));
    const salesPeriod = sum(last(s.sales, period));
    const cost = s.costPrice;
    // Cost prices are entered VAT-inclusive, like selling prices, so take VAT off both at the
    // product's own rate (taxable ÷ total of its sales) before working out the margin.
    const taxablePeriod = sum(last(s.taxable, period));
    const exVat = salesPeriod > 0 ? taxablePeriod / salesPeriod : 1;
    const grossProfit = cost == null ? null : taxablePeriod - cost * exVat * unitsPeriod;
    const stock = stockHistory(s.onHand, s.movement);
    const avgStock = sum(last(stock, period).map((v) => Math.max(0, v))) / Math.min(period, stock.length);
    const f = fById.get(s.productId);
    const forecast = f
      ? {
          model: f.model as ModelName, demandClass: f.demandClass as DemandClass, daily: f.daily, mae: f.mae, rmse: f.rmse,
          relativeMae: f.relativeMae, historyDays: f.historyDays, computedAt: f.computedAt,
          next7: demandRange(f, 7), confidence: (f.historyDays >= 56 ? "ok" : "low") as "low" | "ok",
        }
      : null;
    const rate28 = units28 / 28;
    const dailyRate = forecast ? sum(forecast.daily.slice(0, 7)) / 7 : rate28;
    const r = rById.get(s.productId);
    const rule = r
      ? { minQty: numOrNull(r.minQty), maxQty: numOrNull(r.maxQty), leadTimeDays: r.leadTimeDays, coverDays: r.coverDays, supplier: r.supplier }
      : null;
    const leadTimeDays = rule?.leadTimeDays ?? 3;
    const coverDays = rule?.coverDays ?? 14;
    // No forecast yet: treat daily sales as Poisson, so the spread is the square root of the rate.
    const rmse = forecast?.rmse ?? Math.sqrt(dailyRate);
    const suggestion = suggestReorder(s.onHand, dailyRate, rmse, {
      minQty: rule?.minQty ?? s.reorderLevel, maxQty: rule?.maxQty ?? null, leadTimeDays, coverDays,
    });
    const daysSinceSale = s.lastSoldAt ? Math.floor((now - s.lastSoldAt.getTime()) / 86_400_000) : null;
    return {
      productId: s.productId,
      name: s.name,
      unit: s.unit,
      unitPrice: s.unitPrice,
      costPrice: cost,
      onHand: s.onHand,
      units7,
      units28,
      unitsPeriod,
      salesPeriod,
      grossProfit,
      marginPct: grossProfit != null && taxablePeriod > 0 ? grossProfit / taxablePeriod : null,
      trend: rate28 > 0 ? units7 / 7 / rate28 - 1 : null,
      dailyRate,
      abc: abc.get(s.productId) ?? "C",
      xyz: xyzClass(last(s.units, Math.max(28, period))),
      sellThrough30: sellThrough(sum(last(s.units, 30)), s.onHand),
      daysOfCover: daysOfCover(s.onHand, dailyRate),
      gmroi: cost == null || grossProfit == null ? null : gmroi(grossProfit, avgStock * cost * exVat, period),
      stockValue: cost == null ? null : Math.max(0, s.onHand) * cost,
      lastSoldAt: s.lastSoldAt,
      daysSinceSale,
      dead: s.onHand > 0 && (daysSinceSale == null || daysSinceSale >= DEAD_AFTER_DAYS),
      forecast,
      rule,
      reorder: {
        ...suggestion, leadTimeDays, coverDays, supplier: rule?.supplier ?? null,
        estCost: cost == null ? null : suggestion.quantity * cost,
      },
    };
  });

  const matrix = Object.fromEntries(
    (["A", "B", "C"] as const).flatMap((a) => (["X", "Y", "Z"] as const).map((x) => [`${a}${x}`, 0])),
  ) as PerformanceReport["matrix"];
  for (const p of out) if (p.unitsPeriod > 0) matrix[`${p.abc}${p.xyz}`]++;
  const costed = out.every((p) => p.costPrice != null);
  const dead = out.filter((p) => p.dead);
  return {
    branchId,
    period,
    rows: out,
    totals: {
      sales: sum(out.map((p) => p.salesPeriod)),
      grossProfit: out.some((p) => p.grossProfit != null) ? sum(out.map((p) => p.grossProfit ?? 0)) : null,
      stockValue: out.some((p) => p.stockValue != null) ? sum(out.map((p) => p.stockValue ?? 0)) : null,
      deadStockValue: costed || dead.some((p) => p.stockValue != null) ? sum(dead.map((p) => p.stockValue ?? 0)) : null,
      deadCount: dead.length,
      reorderNow: out.filter((p) => p.reorder.due).length,
    },
    matrix,
    forecastsAt: forecasts.length ? new Date(Math.max(...forecasts.map((f) => f.computedAt.getTime()))) : null,
  };
}

/**
 * Forecasts older than `maxAgeHours` are rebuilt before the report is built, so the
 * screens stay current even where no nightly job runs (local development, new shops).
 */
export async function performanceWithFreshForecasts(
  tx: TenantTx, orgId: string, branchId: string, period: number, opts: { refresh: boolean; maxAgeHours?: number },
) {
  const series = await loadSeries(tx, branchId, Math.max(HISTORY_DAYS, period));
  if (opts.refresh) {
    const at = await forecastsComputedAt(tx, branchId);
    const stale = !at || Date.now() - at.getTime() > (opts.maxAgeHours ?? 20) * 3_600_000;
    // Forecasts use complete days only, so today does not count towards the history.
    const enoughHistory = series.some((s) => {
      const first = s.units.findIndex((u) => u > 0);
      return first >= 0 && s.units.length - 1 - first >= MIN_HISTORY_DAYS;
    });
    if (stale && enoughHistory) await refreshForecasts(tx, orgId, branchId, series);
  }
  const report = await buildPerformance(tx, branchId, period, series);
  return { report, series };
}

export async function saveReorderRule(tx: TenantTx, orgId: string, userId: string, input: ReorderRuleInput) {
  const r = reorderRuleInput.parse(input);
  const values = {
    orgId, branchId: r.branchId, productId: r.productId,
    minQty: r.minQty == null ? null : String(r.minQty), maxQty: r.maxQty == null ? null : String(r.maxQty),
    leadTimeDays: r.leadTimeDays, coverDays: r.coverDays, supplier: r.supplier ?? null, updatedBy: userId, updatedAt: new Date(),
  };
  await tx
    .insert(reorderRules)
    .values(values)
    .onConflictDoUpdate({ target: [reorderRules.orgId, reorderRules.branchId, reorderRules.productId], set: values });
  return values;
}

/** Products to order now or within `withinDays`, most urgent first. */
export function reorderList(report: PerformanceReport, withinDays = 3): Performance[] {
  return report.rows
    .filter((p) => p.reorder.due || (p.reorder.orderInDays != null && p.reorder.orderInDays <= withinDays))
    .sort((a, b) => (a.reorder.orderInDays ?? 999) - (b.reorder.orderInDays ?? 999) || b.dailyRate - a.dailyRate);
}
