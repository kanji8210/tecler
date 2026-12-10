import "server-only";
import { sql, type TenantTx } from "@tecler/db";

/**
 * Data for the dashboards of staff who are not owners or managers.
 * Each loader is scoped to the user's branches; the cashier one to the user's own sales.
 * Credit notes are stored with positive totals and status 'credit_note'.
 */

const TODAY = sql`(now() at time zone 'Africa/Nairobi')::date`;
const MONTH_START = sql`date_trunc('month', now() at time zone 'Africa/Nairobi')::date`;
const SALE_DAY = sql.raw(`(s.sold_at at time zone 'Africa/Nairobi')::date`);

type Row = Record<string, unknown>;
const rows = async <T extends Row>(tx: TenantTx, q: ReturnType<typeof sql>) => (await tx.execute(q)) as unknown as T[];
const num = (v: unknown) => Number(v ?? 0);

function branchList(branchIds: string[]) {
  const ids = branchIds.length ? branchIds : ["00000000-0000-0000-0000-000000000000"];
  return sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `);
}

export interface MethodAmount { method: string; amount: number }
export interface SaleRow { id: string; soldAt: Date; total: number; status: string; method: string | null; etimsStatus: string }

// ---- cashier -----------------------------------------------------------

export interface CashierData {
  sales: { count: number; total: number };
  credits: { count: number; total: number };
  mix: MethodAmount[];
  recent: SaleRow[];
  lastSaleAt: Date | null;
}

export async function loadCashier(tx: TenantTx, userId: string, branchIds: string[]): Promise<CashierData> {
  const mine = sql`s.cashier_id = ${userId} and s.branch_id in (${branchList(branchIds)}) and ${SALE_DAY} = ${TODAY}`;
  const [t] = await rows<{ n: number; total: string; cn: number; ctotal: string; last: Date | null }>(tx, sql`
    select count(*) filter (where s.status = 'completed')::int as n,
      coalesce(sum(s.total) filter (where s.status = 'completed'), 0) as total,
      count(*) filter (where s.status = 'credit_note')::int as cn,
      coalesce(sum(s.total) filter (where s.status = 'credit_note'), 0) as ctotal,
      max(s.sold_at) as last
    from pos.sales s where ${mine}`);
  const mix = await rows<{ method: string; amount: string }>(tx, sql`
    select p.method, sum(p.amount) as amount from pos.payments p join pos.sales s on s.id = p.sale_id
    where ${mine} and s.status = 'completed' group by p.method order by 2 desc`);
  const recent = await rows<{ id: string; sold_at: Date; total: string; status: string; method: string | null; etims_status: string }>(tx, sql`
    select s.id, s.sold_at, s.total, s.status, s.etims_status,
      (select p.method from pos.payments p where p.sale_id = s.id order by p.amount desc limit 1) as method
    from pos.sales s where ${mine} order by s.sold_at desc limit 8`);
  return {
    sales: { count: t?.n ?? 0, total: num(t?.total) },
    credits: { count: t?.cn ?? 0, total: num(t?.ctotal) },
    mix: mix.map((m) => ({ method: m.method, amount: num(m.amount) })),
    recent: recent.map(toSale),
    lastSaleAt: t?.last ? new Date(t.last) : null,
  };
}

// ---- supervisor --------------------------------------------------------

export interface SupervisorData {
  today: { total: number; count: number; avg: number };
  byCashier: { name: string; count: number; total: number; credits: number; lastAt: Date | null }[];
  byHour: { hour: number; total: number }[];
  credits: { id: string; soldAt: Date; total: number; cashier: string }[];
  etims: { pending: number; rejected: number };
}

export async function loadSupervisor(tx: TenantTx, branchIds: string[]): Promise<SupervisorData> {
  const today = sql`s.branch_id in (${branchList(branchIds)}) and ${SALE_DAY} = ${TODAY}`;
  const byCashier = await rows<{ name: string | null; n: number; total: string; cn: number; last: Date | null }>(tx, sql`
    select u.name, count(*) filter (where s.status = 'completed')::int as n,
      coalesce(sum(s.total) filter (where s.status = 'completed'), 0) as total,
      count(*) filter (where s.status = 'credit_note')::int as cn, max(s.sold_at) as last
    from pos.sales s left join "user" u on u.id = s.cashier_id
    where ${today} and s.status <> 'void_draft'
    group by s.cashier_id, u.name order by 3 desc`);
  const byHour = await rows<{ h: number; total: string }>(tx, sql`
    select extract(hour from s.sold_at at time zone 'Africa/Nairobi')::int as h, sum(s.total) as total
    from pos.sales s where ${today} and s.status = 'completed' group by 1`);
  const credits = await rows<{ id: string; sold_at: Date; total: string; name: string | null }>(tx, sql`
    select s.id, s.sold_at, s.total, u.name from pos.sales s left join "user" u on u.id = s.cashier_id
    where ${today} and s.status = 'credit_note' order by s.sold_at desc limit 6`);
  const [e] = await rows<{ pending: number; rejected: number }>(tx, sql`
    select count(*) filter (where s.etims_status = 'pending')::int as pending,
      count(*) filter (where s.etims_status = 'rejected')::int as rejected
    from pos.sales s where s.branch_id in (${branchList(branchIds)})`);

  const cashiers = byCashier.map((c) => ({ name: c.name ?? "Unassigned till", count: c.n, total: num(c.total), credits: c.cn, lastAt: c.last ? new Date(c.last) : null }));
  const total = cashiers.reduce((a, c) => a + c.total, 0);
  const count = cashiers.reduce((a, c) => a + c.count, 0);
  const hours = new Map(byHour.map((h) => [h.h, num(h.total)]));
  return {
    today: { total, count, avg: count ? total / count : 0 },
    byCashier: cashiers,
    byHour: Array.from({ length: 16 }, (_, i) => ({ hour: i + 6, total: hours.get(i + 6) ?? 0 })),
    credits: credits.map((c) => ({ id: c.id, soldAt: new Date(c.sold_at), total: num(c.total), cashier: c.name ?? "Unassigned till" })),
    etims: { pending: e?.pending ?? 0, rejected: e?.rejected ?? 0 },
  };
}

// ---- stock clerk -------------------------------------------------------

export interface StockData {
  low: { id: string; name: string; unit: string; onHand: number; perDay: number; daysLeft: number | null; reorderLevel: number | null }[];
  movements: { at: Date; product: string; kind: string; quantity: number; unit: string; note: string | null }[];
  counts: { products: number; noReorderLevel: number; negative: number; dead: number };
}

export async function loadStock(tx: TenantTx, branchIds: string[]): Promise<StockData> {
  const ids = branchList(branchIds);
  const products = await rows<{ id: string; name: string; unit: string; on_hand: string; sold28: string; reorder_level: string | null; last_sale: Date | null }>(tx, sql`
    select pr.id, pr.name, pr.unit, pr.reorder_level,
      coalesce((select sum(l.on_hand) from inventory.stock_levels l where l.product_id = pr.id and l.branch_id in (${ids})), 0) as on_hand,
      coalesce((select sum(case when s.status = 'credit_note' then -sl.quantity else sl.quantity end)
        from pos.sale_lines sl join pos.sales s on s.id = sl.sale_id
        where sl.product_id = pr.id and s.branch_id in (${ids}) and s.status in ('completed', 'credit_note')
          and s.sold_at > now() - interval '28 days'), 0) as sold28,
      (select max(s.sold_at) from pos.sale_lines sl join pos.sales s on s.id = sl.sale_id
        where sl.product_id = pr.id and s.branch_id in (${ids}) and s.status = 'completed') as last_sale
    from inventory.products pr where pr.active`);

  const all = products.map((p) => {
    const onHand = num(p.on_hand);
    const perDay = Math.max(0, num(p.sold28) / 28);
    return {
      id: p.id, name: p.name, unit: p.unit, onHand, perDay,
      daysLeft: perDay > 0 ? Math.max(0, onHand) / perDay : null,
      reorderLevel: p.reorder_level == null ? null : num(p.reorder_level),
      lastSale: p.last_sale ? new Date(p.last_sale) : null,
    };
  });
  const sixtyDaysAgo = Date.now() - 60 * 86_400_000;
  const low = all
    .filter((p) => p.onHand <= 0 || (p.daysLeft != null && p.daysLeft < 7) || (p.reorderLevel != null && p.onHand <= p.reorderLevel))
    .sort((a, b) => (a.onHand <= 0 ? -1 : a.daysLeft ?? 999) - (b.onHand <= 0 ? -1 : b.daysLeft ?? 999))
    .slice(0, 10)
    .map(({ lastSale: _lastSale, ...p }) => p);

  const movements = await rows<{ created_at: Date; name: string; kind: string; quantity: string; unit: string; note: string | null }>(tx, sql`
    select m.created_at, pr.name, m.kind, m.quantity, pr.unit, m.note
    from inventory.stock_movements m join inventory.products pr on pr.id = m.product_id
    where m.branch_id in (${ids}) and m.kind <> 'sale'
    order by m.created_at desc limit 8`);

  return {
    low,
    movements: movements.map((m) => ({ at: new Date(m.created_at), product: m.name, kind: m.kind, quantity: num(m.quantity), unit: m.unit, note: m.note })),
    counts: {
      products: all.length,
      noReorderLevel: all.filter((p) => p.reorderLevel == null).length,
      negative: all.filter((p) => p.onHand < 0).length,
      dead: all.filter((p) => p.onHand > 0 && (!p.lastSale || p.lastSale.getTime() < sixtyDaysAgo)).length,
    },
  };
}

// ---- accountant --------------------------------------------------------

export interface AccountantData {
  month: { gross: number; credits: number; net: number; vat: number; receipts: number };
  vatByType: { taxType: string; taxable: number; tax: number }[];
  etims: Record<"pending" | "signed" | "rejected" | "not_required", number>;
  mix: MethodAmount[];
  months: { month: string; net: number; vat: number }[];
}

export async function loadAccountant(tx: TenantTx, branchIds: string[]): Promise<AccountantData> {
  const ids = branchList(branchIds);
  const thisMonth = sql`s.branch_id in (${ids}) and ${SALE_DAY} >= ${MONTH_START} and s.status in ('completed', 'credit_note')`;
  const sign = sql`case when s.status = 'credit_note' then -1 else 1 end`;

  const [m] = await rows<{ gross: string; credits: string; vat: string; receipts: number }>(tx, sql`
    select coalesce(sum(s.total) filter (where s.status = 'completed'), 0) as gross,
      coalesce(sum(s.total) filter (where s.status = 'credit_note'), 0) as credits,
      coalesce(sum(${sign} * s.total_tax), 0) as vat,
      count(*) filter (where s.status = 'completed')::int as receipts
    from pos.sales s where ${thisMonth}`);
  const vat = await rows<{ tax_type: string; taxable: string; tax: string }>(tx, sql`
    select sl.tax_type, sum(${sign} * sl.taxable) as taxable, sum(${sign} * sl.tax) as tax
    from pos.sale_lines sl join pos.sales s on s.id = sl.sale_id
    where ${thisMonth} group by 1 order by 1`);
  const etims = await rows<{ etims_status: string; n: number }>(tx, sql`
    select s.etims_status, count(*)::int as n from pos.sales s where ${thisMonth} group by 1`);
  const mix = await rows<{ method: string; amount: string }>(tx, sql`
    select p.method, sum(${sign} * p.amount) as amount from pos.payments p join pos.sales s on s.id = p.sale_id
    where ${thisMonth} group by 1 order by 2 desc`);
  const months = await rows<{ month: string; net: string; vat: string }>(tx, sql`
    select to_char(date_trunc('month', s.sold_at at time zone 'Africa/Nairobi'), 'YYYY-MM') as month,
      sum(${sign} * s.total) as net, sum(${sign} * s.total_tax) as vat
    from pos.sales s
    where s.branch_id in (${ids}) and s.status in ('completed', 'credit_note')
      and ${SALE_DAY} >= (${MONTH_START} - interval '5 months')::date
    group by 1 order by 1 desc`);

  const gross = num(m?.gross);
  const credits = num(m?.credits);
  const counts = Object.fromEntries(etims.map((e) => [e.etims_status, e.n]));
  return {
    month: { gross, credits, net: gross - credits, vat: num(m?.vat), receipts: m?.receipts ?? 0 },
    vatByType: vat.map((v) => ({ taxType: v.tax_type, taxable: num(v.taxable), tax: num(v.tax) })),
    etims: { pending: counts.pending ?? 0, signed: counts.signed ?? 0, rejected: counts.rejected ?? 0, not_required: counts.not_required ?? 0 },
    mix: mix.map((x) => ({ method: x.method, amount: num(x.amount) })),
    months: months.map((x) => ({ month: x.month, net: num(x.net), vat: num(x.vat) })),
  };
}

function toSale(r: { id: string; sold_at: Date; total: string; status: string; method: string | null; etims_status: string }): SaleRow {
  return { id: r.id, soldAt: new Date(r.sold_at), total: num(r.total), status: r.status, method: r.method, etimsStatus: r.etims_status };
}
