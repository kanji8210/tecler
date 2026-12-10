import { and, eq, forecasts, reorderRules, sql, type TenantTx } from "@tecler/db";
import { reorderRuleInput, type ReorderRuleInput } from "./index";
import { addDays, analyzeProducts, HISTORY_DAYS, nairobiToday, type DayRow, type ProductInputRow, type ProductPerformance, type ReorderRule } from "./metrics";

type Row = Record<string, unknown>;
/** Raw query rows: postgres-js returns an array, PGlite (tests) returns { rows }. */
const rows = async <T extends Row>(tx: TenantTx, q: ReturnType<typeof sql>): Promise<T[]> => {
  const r = (await tx.execute(q)) as unknown as T[] | { rows: T[] };
  return Array.isArray(r) ? r : r.rows;
};
const SALE_DAY = sql.raw(`(s.sold_at at time zone 'Africa/Nairobi')::date`);

/**
 * Rebuild the daily facts (analytics.product_day) from sale lines, from `fromDay` to today.
 * Idempotent. Credit notes count as negative sales. Offline tills can sync days late,
 * so callers refresh the last couple of weeks every time and everything on the first run.
 */
export async function refreshProductDays(tx: TenantTx, orgId: string, fromDay?: string, today = nairobiToday()): Promise<{ from: string }> {
  let from = fromDay;
  if (!from) {
    const [r] = await rows<{ has: boolean }>(tx, sql`select exists(select 1 from analytics.product_day) as has`);
    from = addDays(today, r?.has ? -14 : -(HISTORY_DAYS - 1));
  }
  await tx.execute(sql`delete from analytics.product_day where day >= ${from}::date`);
  await tx.execute(sql`
    insert into analytics.product_day (org_id, branch_id, product_id, day, units, revenue, cost, receipts)
    select ${orgId}, s.branch_id, l.product_id, ${SALE_DAY},
      sum(case when s.status = 'credit_note' then -l.quantity else l.quantity end),
      sum(case when s.status = 'credit_note' then -l.total else l.total end),
      sum(case when s.status = 'credit_note' then -l.quantity else l.quantity end * p.cost_price),
      count(distinct s.id) filter (where s.status = 'completed')::int
    from pos.sale_lines l
    join pos.sales s on s.id = l.sale_id
    join inventory.products p on p.id = l.product_id
    where s.status <> 'void_draft' and l.product_id is not null and ${SALE_DAY} >= ${from}::date
    group by s.branch_id, l.product_id, ${SALE_DAY}`);
  return { from };
}

export interface PerformanceOptions {
  branchId: string;
  /** Forecasts, XYZ and reorder suggestions (Biashara plan and up). */
  advanced: boolean;
  today?: string;
}

/** Gather everything the analytics need for one branch and compute the report. */
export async function loadPerformance(tx: TenantTx, opts: PerformanceOptions): Promise<ProductPerformance[]> {
  const today = opts.today ?? nairobiToday();
  const from = addDays(today, -(HISTORY_DAYS - 1));
  const since90 = addDays(today, -90);
  const branch = sql`${opts.branchId}::uuid`;

  const products = await rows<{
    id: string; name: string; unit: string; unit_price: string; cost_price: string | null; reorder_level: string | null;
    created_day: string; on_hand: string; moved_90: string;
    min_qty: string | null; max_qty: string | null; lead_time_days: number | null; supplier: string | null; has_rule: boolean;
  }>(tx, sql`
    select p.id, p.name, p.unit, p.unit_price, p.cost_price, p.reorder_level,
      to_char((p.created_at at time zone 'Africa/Nairobi')::date, 'YYYY-MM-DD') as created_day,
      coalesce((select sum(m.quantity) from inventory.stock_movements m where m.product_id = p.id and m.branch_id = ${branch}), 0) as on_hand,
      coalesce((select sum(m.quantity) from inventory.stock_movements m where m.product_id = p.id and m.branch_id = ${branch}
        and (m.created_at at time zone 'Africa/Nairobi')::date > ${since90}::date), 0) as moved_90,
      r.min_qty, r.max_qty, r.lead_time_days, r.supplier, (r.product_id is not null) as has_rule
    from inventory.products p
    left join analytics.reorder_rules r on r.product_id = p.id and r.branch_id = ${branch}
    where p.active
    order by p.name`);

  const days = await rows<{ product_id: string; day: string; units: string; revenue: string; cost: string | null }>(tx, sql`
    select product_id, to_char(day, 'YYYY-MM-DD') as day, units, revenue, cost
    from analytics.product_day where branch_id = ${branch} and day >= ${from}::date`);
  const byProduct = new Map<string, DayRow[]>();
  for (const d of days) {
    const list = byProduct.get(d.product_id) ?? [];
    list.push({ day: d.day, units: Number(d.units), revenue: Number(d.revenue), cost: d.cost == null ? null : Number(d.cost) });
    byProduct.set(d.product_id, list);
  }

  const items: ProductInputRow[] = products.map((p) => {
    const onHand = Number(p.on_hand);
    const rule: ReorderRule | null = p.has_rule
      ? { minQty: num(p.min_qty), maxQty: num(p.max_qty), leadTimeDays: p.lead_time_days ?? 7, supplier: p.supplier }
      : null;
    return {
      productId: p.id,
      name: p.name,
      unit: p.unit,
      unitPrice: Number(p.unit_price),
      costPrice: num(p.cost_price),
      reorderLevel: num(p.reorder_level),
      createdDay: p.created_day,
      onHand,
      onHand90DaysAgo: onHand - Number(p.moved_90),
      days: byProduct.get(p.id) ?? [],
      rule,
    };
  });

  const report = analyzeProducts(items, { today, advanced: opts.advanced });
  if (opts.advanced) await storeForecasts(tx, opts.branchId, today, report);
  return report;
}

const num = (v: string | null) => (v == null ? null : Number(v));

/**
 * Keep today's forecasts in analytics.forecast, so other screens, exports and a later
 * statsforecast worker share one table. Rows the worker wrote (other model names) are kept.
 */
async function storeForecasts(tx: TenantTx, branchId: string, today: string, report: ProductPerformance[]) {
  const values = report.flatMap((r) =>
    (r.forecast?.daily ?? []).map((mid, i) => {
      const spread = 1.2816 * (r.forecast!.sigma ?? 0);
      return sql`(core.current_org_id(), ${branchId}::uuid, ${r.productId}::uuid, ${addDays(today, i + 1)}::date,
        ${Math.max(0, mid - spread).toFixed(3)}, ${mid.toFixed(3)}, ${(mid + spread).toFixed(3)}, ${r.forecast!.model}, ${r.forecast!.mae.toFixed(3)})`;
    }),
  );
  if (values.length === 0) return;
  for (let i = 0; i < values.length; i += 500) {
    await tx.execute(sql`
      insert into analytics.forecast (org_id, branch_id, product_id, day, low, mid, high, model, error)
      values ${sql.join(values.slice(i, i + 500), sql`, `)}
      on conflict (org_id, branch_id, product_id, day) do update
        set low = excluded.low, mid = excluded.mid, high = excluded.high, model = excluded.model, error = excluded.error, created_at = now()
        where analytics.forecast.model in ('seasonal_mean', 'ets', 'croston', 'tsb')`);
  }
}

/** Create or update a product's min/max rule for a branch. Blank min and max removes the rule. */
export async function saveReorderRule(tx: TenantTx, orgId: string, userId: string, input: ReorderRuleInput) {
  const r = reorderRuleInput.parse(input);
  const where = and(eq(reorderRules.productId, r.productId), eq(reorderRules.branchId, r.branchId));
  if (r.minQty == null && r.maxQty == null && !r.supplier) {
    await tx.delete(reorderRules).where(where);
    return null;
  }
  const values = {
    minQty: r.minQty == null ? null : String(r.minQty),
    maxQty: r.maxQty == null ? null : String(r.maxQty),
    leadTimeDays: r.leadTimeDays,
    supplier: r.supplier || null,
    updatedBy: userId,
    updatedAt: new Date(),
  };
  const [row] = await tx
    .insert(reorderRules)
    .values({ orgId, branchId: r.branchId, productId: r.productId, ...values })
    .onConflictDoUpdate({ target: [reorderRules.orgId, reorderRules.branchId, reorderRules.productId], set: values })
    .returning();
  return row!;
}

/** Stored forecast rows for one product (for exports and the product page). */
export async function productForecast(tx: TenantTx, branchId: string, productId: string) {
  return tx
    .select()
    .from(forecasts)
    .where(and(eq(forecasts.branchId, branchId), eq(forecasts.productId, productId), sql`${forecasts.day} > (now() at time zone 'Africa/Nairobi')::date`))
    .orderBy(forecasts.day);
}
