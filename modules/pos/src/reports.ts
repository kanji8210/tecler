/**
 * Sales reports: one filter shape drives the list, the totals, the breakdowns,
 * the comparison with the previous period and the CSV export.
 *
 * Refunds (credit notes) are stored with positive amounts, so every measure here
 * subtracts them. Section and product filters work on sale lines, so with those set
 * the totals only count the matching lines, not the whole sale.
 */
import { sql, type TenantTx } from "@tecler/db";

type SQL = ReturnType<typeof sql>;

export const TZ = "Africa/Nairobi";
export const PAYMENT_METHODS = ["cash", "mpesa", "card", "credit"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const GROUP_BY = ["day", "cashier", "section", "product", "method", "branch", "hour"] as const;
export type GroupBy = (typeof GROUP_BY)[number];

export interface SalesFilter {
  /** Inclusive dates in Nairobi time, YYYY-MM-DD. */
  from: string;
  to: string;
  /** Branches to include. The caller limits these to the user's own branches. */
  branchIds: string[];
  cashierId?: string;
  /** A section id, or "none" for products not in any section. */
  sectionId?: string;
  productId?: string;
  /** A payment method, or "split" for sales paid more than one way. */
  method?: PaymentMethod | "split";
  type?: "all" | "sales" | "refunds";
  etims?: "pending" | "signed" | "rejected" | "not_required";
  /** Buyer name or PIN, eTIMS invoice number, M-Pesa or card code, or the start of the sale number. */
  q?: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NONE = "00000000-0000-0000-0000-000000000000";

/** Today's date in Nairobi. */
export function nairobiToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
}

export const PERIOD_PRESETS = ["today", "yesterday", "week", "month", "last_month"] as const;
export type PeriodPreset = (typeof PERIOD_PRESETS)[number];

/** Date range for a named period. Weeks start on Monday. */
export function presetRange(preset: PeriodPreset, today: string): { from: string; to: string } {
  const d = new Date(`${today}T00:00:00Z`);
  switch (preset) {
    case "today": return { from: today, to: today };
    case "yesterday": { const y = addDays(today, -1); return { from: y, to: y }; }
    case "week": return { from: addDays(today, -((d.getUTCDay() + 6) % 7)), to: today };
    case "month": return { from: `${today.slice(0, 8)}01`, to: today };
    case "last_month": {
      const first = `${today.slice(0, 8)}01`;
      const end = addDays(first, -1);
      return { from: `${end.slice(0, 8)}01`, to: end };
    }
  }
}

/**
 * Read a filter from URL parameters. Anything malformed is dropped rather than rejected,
 * so a hand-edited link still shows something sensible. Branches are left to the caller.
 */
export function parseSalesFilter(params: Record<string, string | string[] | undefined>, today: string): Omit<SalesFilter, "branchIds"> & { period: PeriodPreset | "custom" } {
  const one = (k: string) => {
    const v = params[k];
    return (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
  };
  const preset = PERIOD_PRESETS.find((p) => p === one("period"));
  let from = one("from");
  let to = one("to");
  let period: PeriodPreset | "custom" = "custom";
  if (preset || !from || !DATE.test(from) || (to && !DATE.test(to))) {
    ({ from, to } = presetRange(preset ?? "today", today));
    period = preset ?? "today";
  }
  to = to && DATE.test(to) ? to : from;
  if (to < from) [from, to] = [to, from];
  // Keep one report to at most a year, so a typo can't scan the whole history.
  if (daysBetween(from, to) > 366) from = addDays(to, -365);

  const uuid = (k: string) => { const v = one(k); return v && UUID.test(v) ? v : undefined; };
  const section = one("section");
  const method = one("method");
  const type = one("type");
  const etims = one("etims");
  return {
    period,
    from,
    to,
    cashierId: one("cashier")?.slice(0, 64),
    sectionId: section === "none" ? "none" : uuid("section"),
    productId: uuid("product"),
    method: method === "split" || PAYMENT_METHODS.includes(method as PaymentMethod) ? (method as PaymentMethod | "split") : undefined,
    type: type === "sales" || type === "refunds" ? type : "all",
    etims: etims === "pending" || etims === "signed" || etims === "rejected" || etims === "not_required" ? etims : undefined,
    q: one("q")?.slice(0, 60),
  };
}

const SECTION = sql.raw(`coalesce(l.section_id, p.section_id)`);
const SIGN = sql.raw(`(case when s.status = 'credit_note' then -1 else 1 end)`);

/** Conditions on the sale itself. */
function saleWhere(f: SalesFilter): SQL {
  const parts: SQL[] = [
    sql`s.status <> 'void_draft'`,
    sql`s.branch_id in (${sql.join((f.branchIds.length ? f.branchIds : [NONE]).map((id) => sql`${id}::uuid`), sql`, `)})`,
    sql`s.sold_at >= (${f.from}::date)::timestamp at time zone ${TZ}`,
    sql`s.sold_at < (${f.to}::date + 1)::timestamp at time zone ${TZ}`,
  ];
  if (f.cashierId) parts.push(sql`s.cashier_id = ${f.cashierId}`);
  if (f.type === "sales") parts.push(sql`s.status = 'completed'`);
  if (f.type === "refunds") parts.push(sql`s.status = 'credit_note'`);
  if (f.etims) parts.push(sql`s.etims_status = ${f.etims}`);
  if (f.method === "split") parts.push(sql`(select count(distinct x.method) from pos.payments x where x.sale_id = s.id) > 1`);
  else if (f.method) parts.push(sql`exists (select 1 from pos.payments x where x.sale_id = s.id and x.method = ${f.method})`);
  if (f.q) {
    const like = `%${f.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    parts.push(sql`(
      s.buyer_name ilike ${like} or s.buyer_pin ilike ${like}
      or s.etims_invoice_no::text = ${f.q}
      or s.id::text like ${`${f.q.toLowerCase().replace(/[\\%_]/g, "")}%`}
      or exists (select 1 from pos.payments x where x.sale_id = s.id and x.provider_ref ilike ${like})
    )`);
  }
  return sql.join(parts, sql` and `);
}

/** Conditions on sale lines (l), with the product (p) joined for its current section. */
function lineWhere(f: SalesFilter): SQL {
  const parts: SQL[] = [sql`true`];
  if (f.sectionId === "none") parts.push(sql`${SECTION} is null`);
  else if (f.sectionId) parts.push(sql`${SECTION} = ${f.sectionId}::uuid`);
  if (f.productId) parts.push(sql`l.product_id = ${f.productId}::uuid`);
  return sql.join(parts, sql` and `);
}

const hasLineFilter = (f: SalesFilter) => Boolean(f.sectionId || f.productId);

type Row = Record<string, unknown>;
async function rows<T extends Row>(tx: TenantTx, q: SQL): Promise<T[]> {
  const r = (await tx.execute(q)) as unknown;
  return (Array.isArray(r) ? r : (r as { rows: T[] }).rows) as T[];
}
const n = (v: unknown) => (v == null ? 0 : Number(v));

/** The measures every summary and breakdown row carries. */
const MEASURES = sql.raw(`
  count(distinct s.id) filter (where s.status = 'completed')::int as sales,
  count(distinct s.id) filter (where s.status = 'credit_note')::int as refunds,
  coalesce(sum(l.unit_price * l.quantity) filter (where s.status = 'completed'), 0) as gross,
  coalesce(sum(l.discount) filter (where s.status = 'completed'), 0) as discounts,
  coalesce(sum(l.total) filter (where s.status = 'completed'), 0) as sales_total,
  coalesce(sum(l.total) filter (where s.status = 'credit_note'), 0) as refund_total,
  coalesce(sum(l.quantity * (case when s.status = 'credit_note' then -1 else 1 end)), 0) as items,
  coalesce(sum(l.taxable * (case when s.status = 'credit_note' then -1 else 1 end)), 0) as net_ex_vat,
  coalesce(sum(p.cost_price * l.quantity * (l.taxable / nullif(l.total, 0)) * (case when s.status = 'credit_note' then -1 else 1 end)), 0) as cost,
  coalesce(sum(l.taxable * (case when s.status = 'credit_note' then -1 else 1 end)) filter (where p.cost_price is not null), 0) as costed_ex_vat,
  count(*) filter (where p.cost_price is null)::int as lines_without_cost,
  count(*)::int as lines
`);

export interface SalesTotals {
  sales: number;
  refunds: number;
  /** Before discounts. */
  gross: number;
  discounts: number;
  salesTotal: number;
  refundTotal: number;
  /** Sales less refunds, VAT-inclusive. */
  net: number;
  avgSale: number;
  items: number;
  /**
   * Net sales without VAT less cost of goods without VAT, over the lines whose product has a
   * cost price. Null when none do; see linesWithoutCost for how many were left out.
   */
  margin: number | null;
  marginPct: number | null;
  linesWithoutCost: number;
}

function totalsOf(r: Row): SalesTotals {
  const salesTotal = n(r.sales_total);
  const refundTotal = n(r.refund_total);
  const sales = n(r.sales);
  const netExVat = n(r.net_ex_vat);
  const missing = n(r.lines_without_cost);
  const costedExVat = n(r.costed_ex_vat);
  const costed = n(r.lines) - missing;
  const margin = costed > 0 ? costedExVat - n(r.cost) : null;
  return {
    sales,
    refunds: n(r.refunds),
    gross: n(r.gross),
    discounts: n(r.discounts),
    salesTotal,
    refundTotal,
    net: salesTotal - refundTotal,
    avgSale: sales ? salesTotal / sales : 0,
    items: n(r.items),
    margin,
    marginPct: margin != null && costedExVat > 0 ? margin / costedExVat : null,
    linesWithoutCost: missing,
  };
}

const FROM = sql.raw(`pos.sales s join pos.sale_lines l on l.sale_id = s.id left join inventory.products p on p.id = l.product_id`);

export async function salesTotals(tx: TenantTx, f: SalesFilter): Promise<SalesTotals> {
  const [r] = await rows(tx, sql`select ${MEASURES} from ${FROM} where ${saleWhere(f)} and ${lineWhere(f)}`);
  return totalsOf(r ?? {});
}

/** The same filter over the same number of days just before. */
export function previousPeriod(f: SalesFilter): SalesFilter {
  const days = daysBetween(f.from, f.to);
  return { ...f, from: addDays(f.from, -days), to: addDays(f.from, -1) };
}

export interface BreakdownRow extends SalesTotals { key: string; label: string; share: number }

export interface Breakdown {
  by: GroupBy;
  rows: BreakdownRow[];
  /** Payment breakdowns count whole sales even when a section or product filter is set. */
  wholeSales: boolean;
}

/** Totals split by one dimension, biggest first (days and hours in time order). */
export async function salesBreakdown(tx: TenantTx, f: SalesFilter, by: GroupBy, limit = 50): Promise<Breakdown> {
  if (by === "method") return { by, rows: await methodBreakdown(tx, f), wholeSales: hasLineFilter(f) };

  const dims: Record<Exclude<GroupBy, "method">, { key: string; label: string; join?: string; order?: string }> = {
    day: { key: `to_char(s.sold_at at time zone '${TZ}', 'YYYY-MM-DD')`, label: `to_char(s.sold_at at time zone '${TZ}', 'Dy DD Mon')`, order: "key" },
    hour: { key: `lpad(extract(hour from s.sold_at at time zone '${TZ}')::text, 2, '0')`, label: `lpad(extract(hour from s.sold_at at time zone '${TZ}')::text, 2, '0') || ':00'`, order: "key" },
    cashier: { key: `coalesce(s.cashier_id, '')`, label: `coalesce(u.name, 'Unknown')`, join: `left join "user" u on u.id = s.cashier_id` },
    branch: { key: `s.branch_id::text`, label: `b.name`, join: `join core.branches b on b.id = s.branch_id` },
    section: { key: `coalesce(${"coalesce(l.section_id, p.section_id)"}::text, 'none')`, label: `coalesce(sec.name, 'No section')`, join: `left join inventory.sections sec on sec.id = coalesce(l.section_id, p.section_id)` },
    product: { key: `coalesce(l.product_id::text, l.name)`, label: `l.name` },
  };
  const d = dims[by];
  const r = await rows(tx, sql`
    select ${sql.raw(d.key)} as key, max(${sql.raw(d.label)}) as label, ${MEASURES}
    from ${FROM} ${sql.raw(d.join ?? "")}
    where ${saleWhere(f)} and ${lineWhere(f)}
    group by 1
    order by ${sql.raw(d.order === "key" ? "1" : "coalesce(sum(l.total * (case when s.status = 'credit_note' then -1 else 1 end)), 0) desc")}
    limit ${limit}`);
  const out = r.map((x) => ({ key: String(x.key), label: String(x.label ?? ""), ...totalsOf(x), share: 0 }));
  return { by, rows: withShare(out), wholeSales: false };
}

function withShare(r: BreakdownRow[]): BreakdownRow[] {
  const total = r.reduce((s, x) => s + Math.max(0, x.net), 0);
  return r.map((x) => ({ ...x, share: total > 0 ? Math.max(0, x.net) / total : 0 }));
}

const METHOD_LABEL: Record<string, string> = { cash: "Cash", mpesa: "M-Pesa", card: "Card", credit: "On credit" };
export const methodLabel = (m: string) => METHOD_LABEL[m] ?? m;

/** Money taken by payment method. Uses payment amounts, so a split sale counts in each of its methods. */
async function methodBreakdown(tx: TenantTx, f: SalesFilter): Promise<BreakdownRow[]> {
  const lineFilter = hasLineFilter(f)
    ? sql`and exists (select 1 from pos.sale_lines l left join inventory.products p on p.id = l.product_id where l.sale_id = s.id and ${lineWhere(f)})`
    : sql``;
  const r = await rows(tx, sql`
    select x.method as key,
      count(distinct s.id) filter (where s.status = 'completed')::int as sales,
      count(distinct s.id) filter (where s.status = 'credit_note')::int as refunds,
      coalesce(sum(x.amount) filter (where s.status = 'completed'), 0) as sales_total,
      coalesce(sum(x.amount) filter (where s.status = 'credit_note'), 0) as refund_total
    from pos.payments x join pos.sales s on s.id = x.sale_id
    where ${saleWhere(f)} ${lineFilter} and x.status = 'succeeded'
    group by 1 order by sum(x.amount * ${SIGN}) desc`);
  return withShare(r.map((x) => ({
    key: String(x.key),
    label: methodLabel(String(x.key)),
    ...totalsOf({ ...x, gross: x.sales_total }),
    items: 0,
  }) as BreakdownRow));
}

export interface SaleListRow {
  id: string;
  soldAt: Date;
  status: string;
  etimsStatus: string;
  etimsInvoiceNo: number | null;
  branch: string;
  cashier: string | null;
  buyer: string | null;
  methods: string[];
  items: number;
  total: number;
  /** With a section or product filter, the part of the sale that matches. */
  matched: number;
}

/** Sales matching the filter, newest first. */
export async function listSales(tx: TenantTx, f: SalesFilter, opts: { limit?: number; offset?: number } = {}): Promise<{ rows: SaleListRow[]; more: boolean }> {
  const limit = opts.limit ?? 50;
  const r = await rows(tx, sql`
    select s.id, s.sold_at, s.status, s.etims_status, s.etims_invoice_no, s.total,
      coalesce(s.buyer_name, s.buyer_pin) as buyer, b.name as branch, u.name as cashier,
      (select array_agg(distinct x.method) from pos.payments x where x.sale_id = s.id) as methods,
      sum(l.quantity) as items, sum(l.total) as matched
    from ${FROM}
      join core.branches b on b.id = s.branch_id
      left join "user" u on u.id = s.cashier_id
    where ${saleWhere(f)} and ${lineWhere(f)}
    group by s.id, b.name, u.name
    order by s.sold_at desc
    limit ${limit + 1} offset ${opts.offset ?? 0}`);
  const list = r.slice(0, limit).map((x) => ({
    id: String(x.id),
    soldAt: new Date(x.sold_at as string),
    status: String(x.status),
    etimsStatus: String(x.etims_status),
    etimsInvoiceNo: x.etims_invoice_no == null ? null : Number(x.etims_invoice_no),
    branch: String(x.branch),
    cashier: (x.cashier as string | null) ?? null,
    buyer: (x.buyer as string | null) ?? null,
    methods: parseArray(x.methods),
    items: n(x.items),
    total: n(x.total),
    matched: n(x.matched),
  }));
  return { rows: list, more: r.length > limit };
}

/** Postgres arrays come back as arrays from some drivers and as "{a,b}" from others. */
function parseArray(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(String);
  if (typeof v === "string" && v.startsWith("{")) return v.slice(1, -1).split(",").filter(Boolean);
  return [];
}

export interface SaleDetail {
  id: string;
  soldAt: Date;
  status: string;
  branchId: string;
  branch: string;
  cashierId: string | null;
  cashier: string | null;
  buyerName: string | null;
  buyerPin: string | null;
  etimsStatus: string;
  etimsInvoiceNo: number | null;
  originalSaleId: string | null;
  total: number;
  totalTax: number;
  /** Put on a customer's account, or taken off it by a credit note. */
  onAccount: number;
  lines: { name: string; section: string | null; quantity: number; unitPrice: number; discount: number; total: number; costPrice: number | null }[];
  payments: { method: string; amount: number; providerRef: string | null; status: string }[];
}

/** One sale with its lines and payments, or null if it isn't in the given branches. */
export async function saleDetail(tx: TenantTx, id: string, branchIds: string[]): Promise<SaleDetail | null> {
  if (!UUID.test(id)) return null;
  const [s] = await rows(tx, sql`
    select s.*, b.name as branch, u.name as cashier
    from pos.sales s join core.branches b on b.id = s.branch_id left join "user" u on u.id = s.cashier_id
    where s.id = ${id}::uuid
      and s.branch_id in (${sql.join((branchIds.length ? branchIds : [NONE]).map((b) => sql`${b}::uuid`), sql`, `)})`);
  if (!s) return null;
  const lines = await rows(tx, sql`
    select l.name, l.quantity, l.unit_price, l.discount, l.total, sec.name as section, p.cost_price
    from pos.sale_lines l
      left join inventory.products p on p.id = l.product_id
      left join inventory.sections sec on sec.id = coalesce(l.section_id, p.section_id)
    where l.sale_id = ${id}::uuid order by l.line_no`);
  const pays = await rows(tx, sql`select method, amount, provider_ref, status from pos.payments where sale_id = ${id}::uuid order by created_at`);
  return {
    id: String(s.id),
    soldAt: new Date(s.sold_at as string),
    status: String(s.status),
    branchId: String(s.branch_id),
    branch: String(s.branch),
    cashierId: (s.cashier_id as string | null) ?? null,
    cashier: (s.cashier as string | null) ?? null,
    buyerName: (s.buyer_name as string | null) ?? null,
    buyerPin: (s.buyer_pin as string | null) ?? null,
    etimsStatus: String(s.etims_status),
    etimsInvoiceNo: s.etims_invoice_no == null ? null : Number(s.etims_invoice_no),
    originalSaleId: (s.original_sale_id as string | null) ?? null,
    total: n(s.total),
    totalTax: n(s.total_tax),
    onAccount: n(s.on_account),
    lines: lines.map((l) => ({
      name: String(l.name),
      section: (l.section as string | null) ?? null,
      quantity: n(l.quantity),
      unitPrice: n(l.unit_price),
      discount: n(l.discount),
      total: n(l.total),
      costPrice: l.cost_price == null ? null : n(l.cost_price),
    })),
    payments: pays.map((p) => ({ method: String(p.method), amount: n(p.amount), providerRef: (p.provider_ref as string | null) ?? null, status: String(p.status) })),
  };
}

/** People who have rung up sales in these branches, for the cashier filter. */
export async function salesCashiers(tx: TenantTx, branchIds: string[]): Promise<{ id: string; name: string }[]> {
  const r = await rows(tx, sql`
    select distinct s.cashier_id as id, coalesce(u.name, 'Unknown') as name
    from pos.sales s left join "user" u on u.id = s.cashier_id
    where s.cashier_id is not null
      and s.branch_id in (${sql.join((branchIds.length ? branchIds : [NONE]).map((b) => sql`${b}::uuid`), sql`, `)})
    order by 2`);
  return r.map((x) => ({ id: String(x.id), name: String(x.name) }));
}
