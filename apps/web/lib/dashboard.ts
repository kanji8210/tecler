import "server-only";
import { sql, type TenantTx } from "@tecler/db";

const DAY = sql`(now() at time zone 'Africa/Nairobi')::date`;
const LOCAL_DATE = (col: string) => sql.raw(`(${col} at time zone 'Africa/Nairobi')::date`);

export interface DashboardData {
  today: { total: number; count: number; tax: number; avg: number };
  yesterday: { total: number; count: number };
  week: { day: string; total: number }[];
  paymentMix: { method: string; amount: number }[];
  lowStock: { name: string; onHand: number; reorderLevel: number }[];
  recent: { id: string; soldAt: Date; total: number; etimsStatus: string; method: string | null }[];
  pendingEtims: number;
  counts: { products: number; staff: number; branches: number; devices: number };
}

type Row = Record<string, unknown>;
const rows = async <T extends Row>(tx: TenantTx, q: ReturnType<typeof sql>) => (await tx.execute(q)) as unknown as T[];

/** Everything the dashboard shows, scoped to the user's branches. */
export async function loadDashboard(tx: TenantTx, branchIds: string[]): Promise<DashboardData> {
  const ids = branchIds.length ? branchIds : ["00000000-0000-0000-0000-000000000000"];
  const inBranches = sql`s.branch_id in (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})`;
  const saleDay = LOCAL_DATE("s.sold_at");

  const [totals] = await rows<{ t_total: string; t_count: number; t_tax: string; y_total: string; y_count: number; pending: number }>(tx, sql`
    select
      coalesce(sum(s.total) filter (where ${saleDay} = ${DAY}), 0) as t_total,
      count(*) filter (where ${saleDay} = ${DAY})::int as t_count,
      coalesce(sum(s.total_tax) filter (where ${saleDay} = ${DAY}), 0) as t_tax,
      coalesce(sum(s.total) filter (where ${saleDay} = ${DAY} - 1), 0) as y_total,
      count(*) filter (where ${saleDay} = ${DAY} - 1)::int as y_count,
      count(*) filter (where s.etims_status = 'pending')::int as pending
    from pos.sales s where ${inBranches} and s.status <> 'void_draft'`);

  const week = await rows<{ day: string; total: string }>(tx, sql`
    select to_char(d, 'YYYY-MM-DD') as day, coalesce(sum(s.total), 0) as total
    from generate_series(${DAY} - 6, ${DAY}, interval '1 day') d
    left join pos.sales s on ${saleDay} = d::date and ${inBranches} and s.status <> 'void_draft'
    group by d order by d`);

  const mix = await rows<{ method: string; amount: string }>(tx, sql`
    select p.method, sum(p.amount) as amount from pos.payments p
    join pos.sales s on s.id = p.sale_id
    where ${inBranches} and ${saleDay} > ${DAY} - 7
    group by p.method order by 2 desc`);

  const low = await rows<{ name: string; on_hand: string; reorder_level: string }>(tx, sql`
    select pr.name, coalesce(sum(l.on_hand), 0) as on_hand, pr.reorder_level
    from inventory.products pr
    left join inventory.stock_levels l on l.product_id = pr.id and l.branch_id in (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})
    where pr.active and pr.reorder_level is not null
    group by pr.id having coalesce(sum(l.on_hand), 0) <= pr.reorder_level
    order by 2 asc limit 6`);

  const recent = await rows<{ id: string; sold_at: Date; total: string; etims_status: string; method: string | null }>(tx, sql`
    select s.id, s.sold_at, s.total, s.etims_status,
      (select p.method from pos.payments p where p.sale_id = s.id order by p.amount desc limit 1) as method
    from pos.sales s where ${inBranches} order by s.sold_at desc limit 6`);

  const [counts] = await rows<{ products: number; staff: number; branches: number; devices: number }>(tx, sql`
    select (select count(*) from inventory.products)::int as products,
           (select count(*) from core.staff)::int as staff,
           (select count(*) from core.branches)::int as branches,
           (select count(*) from core.devices where revoked_at is null)::int as devices`);

  const t = Number(totals?.t_total ?? 0);
  const c = totals?.t_count ?? 0;
  return {
    today: { total: t, count: c, tax: Number(totals?.t_tax ?? 0), avg: c ? t / c : 0 },
    yesterday: { total: Number(totals?.y_total ?? 0), count: totals?.y_count ?? 0 },
    week: week.map((w) => ({ day: w.day, total: Number(w.total) })),
    paymentMix: mix.map((m) => ({ method: m.method, amount: Number(m.amount) })),
    lowStock: low.map((l) => ({ name: l.name, onHand: Number(l.on_hand), reorderLevel: Number(l.reorder_level) })),
    recent: recent.map((r) => ({ id: r.id, soldAt: new Date(r.sold_at), total: Number(r.total), etimsStatus: r.etims_status, method: r.method })),
    pendingEtims: totals?.pending ?? 0,
    counts: counts ?? { products: 0, staff: 0, branches: 0, devices: 0 },
  };
}
