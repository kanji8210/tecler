import "server-only";
import { sql, type TenantTx } from "@tecler/db";
import type { Role } from "@tecler/platform";

/** Which dashboard a role lands on. Owners and managers share the full business view. */
export type DashboardKind = "business" | "supervisor" | "cashier" | "stock" | "accounts";

export function dashboardFor(role: Role): DashboardKind {
  switch (role) {
    case "supervisor": return "supervisor";
    case "cashier": return "cashier";
    case "stock_clerk": return "stock";
    case "accountant": return "accounts";
    default: return "business";
  }
}

const TZ = "Africa/Nairobi";
const TODAY = sql.raw(`(now() at time zone '${TZ}')::date`);
const SALE_DAY = sql.raw(`(s.sold_at at time zone '${TZ}')::date`);
const NONE = "00000000-0000-0000-0000-000000000000";

type Row = Record<string, unknown>;
async function rows<T extends Row>(tx: TenantTx, q: ReturnType<typeof sql>): Promise<T[]> {
  const r = (await tx.execute(q)) as unknown;
  return (Array.isArray(r) ? r : (r as { rows: T[] }).rows) as T[];
}
const n = (v: unknown) => (v == null ? 0 : Number(v));
const inBranches = (ids: string[]) =>
  sql`s.branch_id in (${sql.join((ids.length ? ids : [NONE]).map((id) => sql`${id}::uuid`), sql`, `)})`;

export interface SaleRow { id: string; soldAt: Date; total: number; status: string; etimsStatus: string; method: string | null; cashier: string | null; items: number }

async function recentSales(tx: TenantTx, where: ReturnType<typeof sql>, limit: number): Promise<SaleRow[]> {
  const r = await rows<{ id: string; sold_at: Date; total: string; status: string; etims_status: string; method: string | null; cashier: string | null; items: string }>(tx, sql`
    select s.id, s.sold_at, s.total, s.status, s.etims_status, u.name as cashier,
      (select p.method from pos.payments p where p.sale_id = s.id order by p.amount desc limit 1) as method,
      (select coalesce(sum(l.quantity), 0) from pos.sale_lines l where l.sale_id = s.id) as items
    from pos.sales s left join "user" u on u.id = s.cashier_id
    where ${where} order by s.sold_at desc limit ${limit}`);
  return r.map((x) => ({ id: x.id, soldAt: new Date(x.sold_at), total: n(x.total), status: x.status, etimsStatus: x.etims_status, method: x.method, cashier: x.cashier, items: n(x.items) }));
}

/* ---------- Cashier ---------- */

export interface CashierData {
  today: { total: number; count: number; avg: number; items: number };
  yesterday: { total: number; count: number };
  byMethod: { method: string; amount: number; count: number }[];
  recent: SaleRow[];
  outOfStock: { name: string; onHand: number }[];
}

/** The cashier's own day: what they sold, how customers paid, and items to flag. */
export async function loadCashier(tx: TenantTx, userId: string, branchIds: string[]): Promise<CashierData> {
  const mine = sql`s.cashier_id = ${userId} and ${inBranches(branchIds)} and s.status <> 'void_draft'`;
  const [t] = await rows<{ t_total: string; t_count: number; y_total: string; y_count: number; items: string }>(tx, sql`
    select coalesce(sum(case when s.status = 'credit_note' then -s.total else s.total end) filter (where ${SALE_DAY} = ${TODAY}), 0) as t_total,
      count(*) filter (where ${SALE_DAY} = ${TODAY} and s.status = 'completed')::int as t_count,
      coalesce(sum(case when s.status = 'credit_note' then -s.total else s.total end) filter (where ${SALE_DAY} = ${TODAY} - 1), 0) as y_total,
      count(*) filter (where ${SALE_DAY} = ${TODAY} - 1 and s.status = 'completed')::int as y_count,
      (select coalesce(sum(l.quantity), 0) from pos.sale_lines l join pos.sales s on s.id = l.sale_id where ${mine} and ${SALE_DAY} = ${TODAY}) as items
    from pos.sales s where ${mine}`);
  const byMethod = await rows<{ method: string; amount: string; count: number }>(tx, sql`
    select p.method, sum(p.amount) as amount, count(*)::int as count from pos.payments p join pos.sales s on s.id = p.sale_id
    where ${mine} and ${SALE_DAY} = ${TODAY} group by 1 order by 2 desc`);
  const out = await rows<{ name: string; on_hand: string }>(tx, sql`
    select pr.name, coalesce((select sum(m.quantity) from inventory.stock_movements m where m.product_id = pr.id and m.branch_id in (${sql.join((branchIds.length ? branchIds : [NONE]).map((id) => sql`${id}::uuid`), sql`, `)})), 0) as on_hand
    from inventory.products pr where pr.active
      and exists (select 1 from pos.sale_lines l join pos.sales s on s.id = l.sale_id where l.product_id = pr.id and ${inBranches(branchIds)} and s.sold_at > now() - interval '30 days')
    order by 2 asc, 1 limit 50`);
  const total = n(t?.t_total);
  const count = t?.t_count ?? 0;
  return {
    today: { total, count, avg: count ? total / count : 0, items: n(t?.items) },
    yesterday: { total: n(t?.y_total), count: t?.y_count ?? 0 },
    byMethod: byMethod.map((m) => ({ method: m.method, amount: n(m.amount), count: m.count })),
    recent: await recentSales(tx, mine, 8),
    outOfStock: out.map((o) => ({ name: o.name, onHand: n(o.on_hand) })).filter((o) => o.onHand <= 0).slice(0, 8),
  };
}

/* ---------- Supervisor ---------- */

export interface SupervisorData {
  today: { total: number; count: number; refunds: number; refundTotal: number; pendingEtims: number; rejectedEtims: number };
  hourly: { hour: number; total: number }[];
  byCashier: { name: string; count: number; total: number; refunds: number; last: Date | null }[];
  refunds: SaleRow[];
  lowStock: { name: string; onHand: number; reorderLevel: number }[];
}

/** The floor today: who is selling, refunds to review, the hourly rush, and stock to watch. */
export async function loadSupervisor(tx: TenantTx, branchIds: string[]): Promise<SupervisorData> {
  const scope = sql`${inBranches(branchIds)} and s.status <> 'void_draft'`;
  const [t] = await rows<{ total: string; count: number; refunds: number; refund_total: string; pending: number; rejected: number }>(tx, sql`
    select coalesce(sum(s.total) filter (where ${SALE_DAY} = ${TODAY} and s.status = 'completed'), 0) as total,
      count(*) filter (where ${SALE_DAY} = ${TODAY} and s.status = 'completed')::int as count,
      count(*) filter (where ${SALE_DAY} = ${TODAY} and s.status = 'credit_note')::int as refunds,
      coalesce(sum(s.total) filter (where ${SALE_DAY} = ${TODAY} and s.status = 'credit_note'), 0) as refund_total,
      count(*) filter (where s.etims_status = 'pending')::int as pending,
      count(*) filter (where s.etims_status = 'rejected')::int as rejected
    from pos.sales s where ${scope}`);
  const hourly = await rows<{ h: number; total: string }>(tx, sql`
    select h, coalesce(sum(s.total), 0) as total from generate_series(6, 22) h
    left join pos.sales s on ${scope} and s.status = 'completed' and ${SALE_DAY} = ${TODAY}
      and extract(hour from s.sold_at at time zone ${TZ}) = h
    group by h order by h`);
  const byCashier = await rows<{ name: string | null; count: number; total: string; refunds: number; last: Date | null }>(tx, sql`
    select coalesce(u.name, 'Unknown') as name,
      count(*) filter (where s.status = 'completed')::int as count,
      coalesce(sum(s.total) filter (where s.status = 'completed'), 0) as total,
      count(*) filter (where s.status = 'credit_note')::int as refunds,
      max(s.sold_at) as last
    from pos.sales s left join "user" u on u.id = s.cashier_id
    where ${scope} and ${SALE_DAY} = ${TODAY} group by 1 order by 3 desc`);
  const low = await rows<{ name: string; on_hand: string; reorder_level: string }>(tx, sql`
    select pr.name, coalesce(sum(m.quantity), 0) as on_hand, pr.reorder_level
    from inventory.products pr
    left join inventory.stock_movements m on m.product_id = pr.id and m.branch_id in (${sql.join((branchIds.length ? branchIds : [NONE]).map((id) => sql`${id}::uuid`), sql`, `)})
    where pr.active and pr.reorder_level is not null
    group by pr.id having coalesce(sum(m.quantity), 0) <= pr.reorder_level order by 2 asc limit 8`);
  return {
    today: { total: n(t?.total), count: t?.count ?? 0, refunds: t?.refunds ?? 0, refundTotal: n(t?.refund_total), pendingEtims: t?.pending ?? 0, rejectedEtims: t?.rejected ?? 0 },
    hourly: hourly.map((h) => ({ hour: Number(h.h), total: n(h.total) })),
    byCashier: byCashier.map((c) => ({ name: c.name ?? "Unknown", count: c.count, total: n(c.total), refunds: c.refunds, last: c.last ? new Date(c.last) : null })),
    refunds: await recentSales(tx, sql`${scope} and s.status = 'credit_note' and ${SALE_DAY} >= ${TODAY} - 6`, 6),
    lowStock: low.map((l) => ({ name: l.name, onHand: n(l.on_hand), reorderLevel: n(l.reorder_level) })),
  };
}

/* ---------- Stock clerk ---------- */

export interface StockData {
  counts: { products: number; noBarcode: number; noKraCode: number; noCost: number; negative: number };
  missing: { id: string; name: string; barcode: boolean; itemCode: boolean; cost: boolean }[];
  movements: { at: Date; name: string; kind: string; quantity: number; by: string | null }[];
  negative: { name: string; onHand: number }[];
  receivedToday: number;
}

/** The stock room: data gaps to fix, recent movements and stock that doesn't add up. */
export async function loadStock(tx: TenantTx, branchId: string): Promise<StockData> {
  const [c] = await rows<{ products: number; no_barcode: number; no_kra: number; no_cost: number }>(tx, sql`
    select count(*)::int as products,
      count(*) filter (where barcode is null or barcode = '')::int as no_barcode,
      count(*) filter (where item_code is null or item_code = '')::int as no_kra,
      count(*) filter (where cost_price is null)::int as no_cost
    from inventory.products where active`);
  const missing = await rows<{ id: string; name: string; barcode: string | null; item_code: string | null; cost_price: string | null }>(tx, sql`
    select id, name, barcode, item_code, cost_price from inventory.products
    where active and (barcode is null or barcode = '' or item_code is null or item_code = '' or cost_price is null)
    order by name limit 8`);
  const moves = await rows<{ created_at: Date; name: string; kind: string; quantity: string; by: string | null }>(tx, sql`
    select m.created_at, p.name, m.kind, m.quantity, u.name as by
    from inventory.stock_movements m join inventory.products p on p.id = m.product_id left join "user" u on u.id = m.created_by
    where m.branch_id = ${branchId}::uuid and m.kind <> 'sale'
    order by m.created_at desc limit 8`);
  const negative = await rows<{ name: string; on_hand: string }>(tx, sql`
    select p.name, sum(m.quantity) as on_hand from inventory.stock_movements m join inventory.products p on p.id = m.product_id
    where m.branch_id = ${branchId}::uuid group by p.name having sum(m.quantity) < 0 order by 2 limit 8`);
  const [r] = await rows<{ received: number }>(tx, sql`
    select count(*)::int as received from inventory.stock_movements m
    where m.branch_id = ${branchId}::uuid and m.kind = 'receipt' and (m.created_at at time zone ${TZ})::date = ${TODAY}`);
  return {
    counts: { products: c?.products ?? 0, noBarcode: c?.no_barcode ?? 0, noKraCode: c?.no_kra ?? 0, noCost: c?.no_cost ?? 0, negative: negative.length },
    missing: missing.map((m) => ({ id: m.id, name: m.name, barcode: !!m.barcode, itemCode: !!m.item_code, cost: m.cost_price != null })),
    movements: moves.map((m) => ({ at: new Date(m.created_at), name: m.name, kind: m.kind, quantity: n(m.quantity), by: m.by })),
    negative: negative.map((x) => ({ name: x.name, onHand: n(x.on_hand) })),
    receivedToday: r?.received ?? 0,
  };
}

/* ---------- Accountant ---------- */

export interface AccountsData {
  month: { label: string; gross: number; taxable: number; tax: number; refunds: number; receipts: number; cost: number | null };
  lastMonthGross: number;
  vat: { taxType: string; taxable: number; tax: number; gross: number }[];
  payments: { method: string; amount: number; count: number }[];
  etims: { status: string; count: number; amount: number }[];
  days: { day: string; gross: number; tax: number; receipts: number }[];
}

/** Month to date for the books: sales, VAT by tax type, payments, KRA signing and daily totals. */
export async function loadAccounts(tx: TenantTx, branchIds: string[]): Promise<AccountsData> {
  const monthStart = sql`date_trunc('month', ${TODAY})::date`;
  const scope = sql`${inBranches(branchIds)} and s.status <> 'void_draft'`;
  const thisMonth = sql`${scope} and ${SALE_DAY} >= ${monthStart}`;
  const signed = (col: string) => sql.raw(`case when s.status = 'credit_note' then -${col} else ${col} end`);

  const [m] = await rows<{ gross: string; taxable: string; tax: string; refunds: string; receipts: number; last_gross: string; label: string }>(tx, sql`
    select coalesce(sum(${signed("s.total")}) filter (where ${SALE_DAY} >= ${monthStart}), 0) as gross,
      coalesce(sum(${signed("s.total_taxable")}) filter (where ${SALE_DAY} >= ${monthStart}), 0) as taxable,
      coalesce(sum(${signed("s.total_tax")}) filter (where ${SALE_DAY} >= ${monthStart}), 0) as tax,
      coalesce(sum(s.total) filter (where ${SALE_DAY} >= ${monthStart} and s.status = 'credit_note'), 0) as refunds,
      count(*) filter (where ${SALE_DAY} >= ${monthStart} and s.status = 'completed')::int as receipts,
      coalesce(sum(${signed("s.total")}) filter (where ${SALE_DAY} >= ${monthStart} - interval '1 month' and ${SALE_DAY} < ${monthStart}
        and extract(day from ${SALE_DAY}) <= extract(day from ${TODAY})), 0) as last_gross,
      to_char(${TODAY}, 'FMMonth YYYY') as label
    from pos.sales s where ${scope}`);
  const [cost] = await rows<{ cost: string | null; uncosted: number }>(tx, sql`
    select sum(${signed("l.quantity")} * p.cost_price) as cost, count(*) filter (where p.cost_price is null)::int as uncosted
    from pos.sale_lines l join pos.sales s on s.id = l.sale_id left join inventory.products p on p.id = l.product_id
    where ${thisMonth}`);
  const vat = await rows<{ tax_type: string; taxable: string; tax: string; gross: string }>(tx, sql`
    select l.tax_type, sum(${signed("l.taxable")}) as taxable, sum(${signed("l.tax")}) as tax, sum(${signed("l.total")}) as gross
    from pos.sale_lines l join pos.sales s on s.id = l.sale_id where ${thisMonth} group by 1 order by 1`);
  const payments = await rows<{ method: string; amount: string; count: number }>(tx, sql`
    select p.method, sum(${signed("p.amount")}) as amount, count(*)::int as count
    from pos.payments p join pos.sales s on s.id = p.sale_id where ${thisMonth} group by 1 order by 2 desc`);
  const etims = await rows<{ status: string; count: number; amount: string }>(tx, sql`
    select s.etims_status as status, count(*)::int as count, sum(s.total) as amount from pos.sales s where ${thisMonth} group by 1 order by 1`);
  const days = await rows<{ day: string; gross: string; tax: string; receipts: number }>(tx, sql`
    select to_char(d, 'YYYY-MM-DD') as day, coalesce(sum(${signed("s.total")}), 0) as gross, coalesce(sum(${signed("s.total_tax")}), 0) as tax,
      count(s.id) filter (where s.status = 'completed')::int as receipts
    from generate_series(${monthStart}, ${TODAY}, interval '1 day') d
    left join pos.sales s on ${scope} and ${SALE_DAY} = d::date
    group by d order by d desc`);
  return {
    month: {
      label: m?.label ?? "", gross: n(m?.gross), taxable: n(m?.taxable), tax: n(m?.tax), refunds: n(m?.refunds), receipts: m?.receipts ?? 0,
      cost: cost?.cost == null || (cost.uncosted ?? 0) > 0 ? null : n(cost.cost),
    },
    lastMonthGross: n(m?.last_gross),
    vat: vat.map((v) => ({ taxType: v.tax_type, taxable: n(v.taxable), tax: n(v.tax), gross: n(v.gross) })),
    payments: payments.map((p) => ({ method: p.method, amount: n(p.amount), count: p.count })),
    etims: etims.map((e) => ({ status: e.status, count: e.count, amount: n(e.amount) })),
    days: days.map((d) => ({ day: d.day, gross: n(d.gross), tax: n(d.tax), receipts: d.receipts })),
  };
}
