import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Download } from "lucide-react";
import { getDb, withTenant } from "@tecler/db";
import { listProducts, listSections } from "@tecler/module-inventory/server";
import {
  GROUP_BY, PERIOD_PRESETS, listSales, methodLabel, previousPeriod, salesBreakdown, salesCashiers, salesTotals, type BreakdownRow, type GroupBy, type SalesTotals,
} from "@tecler/module-pos/reports";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { GROUP_LABEL, PERIOD_LABEL, filterParams, salesScope, type Params } from "@/lib/sales";
import { requirePermission } from "@/lib/session";
import { cn, kes } from "@/lib/utils";

export const dynamic = "force-dynamic";

const PAGE = 50;
const select = "min-h-11 w-full rounded-lg border border-line bg-white px-3 text-sm";
const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
const fmtDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const ETIMS_LABEL: Record<string, string> = { pending: "Waiting", signed: "Signed", rejected: "Rejected", not_required: "Not needed" };

export default async function Sales({ searchParams }: { searchParams: Promise<Params> }) {
  const shop = await requirePermission("pos.reports");
  const params = await searchParams;
  const scope = salesScope(shop, params);
  const { filter: f, access, groupBy } = scope;
  const page = Math.max(1, Math.min(200, Number(params.page) || 1));

  // One transaction, one query at a time.
  const data = await withTenant(getDb(), shop.orgId, async (tx) => ({
    totals: await salesTotals(tx, f),
    before: await salesTotals(tx, previousPeriod(f)),
    breakdown: await salesBreakdown(tx, f, groupBy, 30),
    list: await listSales(tx, f, { limit: PAGE, offset: (page - 1) * PAGE }),
    sections: await listSections(tx, { includeArchived: true }),
    products: await listProducts(tx),
    cashiers: access.ownOnly ? [] : await salesCashiers(tx, shop.branches.map((b) => b.id)),
  }));
  const { totals, before, breakdown, list } = data;

  const href = (extra: Record<string, string | undefined>) => `/app/sales?${filterParams(scope, { page: undefined, ...extra })}`;
  const periodText = scope.period !== "custom" ? PERIOD_LABEL[scope.period] : f.from === f.to ? fmtDate(f.from) : `${fmtDate(f.from)} to ${fmtDate(f.to)}`;
  const branchText = scope.branchId ? shop.branches.find((b) => b.id === scope.branchId)?.name : shop.branches.length > 1 ? "All branches" : shop.branches[0]?.name;
  const prev = previousPeriod(f);
  const lineFiltered = Boolean(f.sectionId || f.productId);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-3xl font-bold">{access.ownOnly ? "My sales today" : "Sales"}</h1>
          <p className="text-sm text-muted">{periodText} · {branchText}{lineFiltered ? " · only the items that match the section or product filter" : ""}</p>
        </div>
        {access.exportCsv && (
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm"><a href={`/app/sales/csv?${filterParams(scope)}`}><Download size={14} aria-hidden="true" />Sales CSV</a></Button>
            <Button asChild variant="outline" size="sm"><a href={`/app/sales/csv?${filterParams(scope, { view: "breakdown" })}`}><Download size={14} aria-hidden="true" />By {GROUP_LABEL[groupBy].toLowerCase()} CSV</a></Button>
          </div>
        )}
      </header>

      {!access.ownOnly && (
        <nav aria-label="Period" className="flex flex-wrap items-center gap-2">
          {PERIOD_PRESETS.map((p) => (
            <Link key={p} href={href({ period: p, from: undefined, to: undefined })} aria-current={scope.period === p ? "true" : undefined}
              className={cn("rounded-full border px-3 py-1 text-sm", scope.period === p ? "border-teal bg-teal text-white" : "border-line bg-white hover:bg-mist")}>
              {PERIOD_LABEL[p]}
            </Link>
          ))}
        </nav>
      )}

      <Card>
        <form action="/app/sales" className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
          <input type="hidden" name="by" value={groupBy} />
          {!access.ownOnly && (
            <>
              <div className="flex flex-col gap-1.5"><Label htmlFor="from">From</Label><Input id="from" name="from" type="date" defaultValue={f.from} max={scope.today} /></div>
              <div className="flex flex-col gap-1.5"><Label htmlFor="to">To</Label><Input id="to" name="to" type="date" defaultValue={f.to} max={scope.today} /></div>
            </>
          )}
          {shop.branches.length > 1 && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="branch">Branch</Label>
              <select id="branch" name="branch" defaultValue={scope.branchId ?? ""} className={select}>
                <option value="">All my branches</option>
                {shop.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
          )}
          {!access.ownOnly && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cashier">Cashier</Label>
              <select id="cashier" name="cashier" defaultValue={f.cashierId ?? ""} className={select}>
                <option value="">Everyone</option>
                {data.cashiers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="section">Section</Label>
            <select id="section" name="section" defaultValue={f.sectionId ?? ""} className={select}>
              <option value="">All sections</option>
              {data.sections.map((s) => <option key={s.id} value={s.id}>{s.name}{s.active ? "" : " (archived)"}</option>)}
              <option value="none">No section</option>
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="product">Product</Label>
            <select id="product" name="product" defaultValue={f.productId ?? ""} className={select}>
              <option value="">All products</option>
              {data.products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="method">Paid by</Label>
            <select id="method" name="method" defaultValue={f.method ?? ""} className={select}>
              <option value="">Any way</option>
              <option value="cash">Cash</option>
              <option value="mpesa">M-Pesa</option>
              <option value="card">Card</option>
              <option value="credit">On credit</option>
              <option value="split">Split payment</option>
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="type">Show</Label>
            <select id="type" name="type" defaultValue={f.type ?? "all"} className={select}>
              <option value="all">Sales and refunds</option>
              <option value="sales">Sales only</option>
              <option value="refunds">Refunds only</option>
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="etims">KRA eTIMS</Label>
            <select id="etims" name="etims" defaultValue={f.etims ?? ""} className={select}>
              <option value="">Any</option>
              {Object.entries(ETIMS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <Label htmlFor="q">Search</Label>
            <Input id="q" name="q" defaultValue={f.q ?? ""} placeholder="M-Pesa code, buyer, KRA PIN or invoice no." />
          </div>
          <div className="flex gap-2">
            <Button type="submit" className="flex-1">Apply</Button>
            <Button asChild variant="outline"><Link href={`/app/sales?by=${groupBy}`}>Clear</Link></Button>
          </div>
        </form>
      </Card>

      <section aria-label="Totals" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
        <Stat label="Net sales" value={kes(totals.net)} note="Sales less refunds" change={change(totals.net, before.net)} prevLabel={`${fmtDate(prev.from)}${prev.from === prev.to ? "" : ` to ${fmtDate(prev.to)}`}`} />
        <Stat label="Sales" value={String(totals.sales)} note={`${qty(totals.items)} items`} change={change(totals.sales, before.sales)} />
        <Stat label="Average sale" value={kes(totals.avgSale)} change={change(totals.avgSale, before.avgSale)} />
        <Stat label="Refunds" value={kes(totals.refundTotal)} note={`${totals.refunds} credit note${totals.refunds === 1 ? "" : "s"}`} tone={totals.refunds ? "warn" : undefined} />
        <Stat label="Discounts given" value={kes(totals.discounts)} note={totals.gross > 0 ? `${pct(totals.discounts / totals.gross)} of full price` : undefined} />
        {access.costs && (
          <Stat
            label="Gross margin"
            value={totals.margin == null ? "Needs costs" : kes(totals.margin)}
            note={[
              totals.marginPct == null ? (totals.margin == null ? "Add cost prices to products" : "Without VAT") : `${pct(totals.marginPct)} without VAT`,
              totals.linesWithoutCost ? `${totals.linesWithoutCost} item lines without a cost price left out` : "",
            ].filter(Boolean).join(". ")}
          />
        )}
      </section>

      <Card className="flex flex-col gap-4 p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4">
          <h2 className="font-display text-lg font-semibold">Breakdown</h2>
          <nav aria-label="Group by" className="inline-flex flex-wrap rounded-lg border border-line bg-white p-0.5">
            {GROUP_BY.filter((g) => !(access.ownOnly && (g === "cashier" || g === "day")) && !(g === "branch" && shop.branches.length < 2)).map((g) => (
              <Link key={g} href={href({ by: g })} aria-current={g === groupBy ? "true" : undefined}
                className={cn("rounded-md px-3 py-1.5 text-sm font-medium", g === groupBy ? "bg-teal text-white" : "text-muted hover:bg-mist")}>
                {GROUP_LABEL[g]}
              </Link>
            ))}
          </nav>
        </div>
        {breakdown.wholeSales && <p className="px-4 text-xs text-muted">Payments are counted for whole sales that include the filtered items.</p>}
        <div className="overflow-x-auto">
          <BreakdownTable rows={breakdown.rows} by={groupBy} costs={access.costs} drill={(r) => drillHref(r, groupBy, href, access.ownOnly)} />
        </div>
      </Card>

      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="border-b border-line text-muted">
            <tr>
              <th className="p-3">Time</th><th className="p-3">Branch</th><th className="p-3">Cashier</th><th className="p-3">Paid by</th>
              <th className="p-3">Buyer</th><th className="p-3">KRA</th><th className="p-3 text-right">Items</th><th className="p-3 text-right">Total</th><th className="p-3"><span className="sr-only">Open</span></th>
            </tr>
          </thead>
          <tbody>
            {list.rows.length === 0 && <tr><td colSpan={9} className="p-6 text-center text-muted">No sales match these filters.</td></tr>}
            {list.rows.map((s) => {
              const refund = s.status === "credit_note";
              return (
                <tr key={s.id} className="border-b border-line last:border-0">
                  <td className="p-3 whitespace-nowrap">{s.soldAt.toLocaleString("en-KE", { timeZone: "Africa/Nairobi", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</td>
                  <td className="p-3">{s.branch}</td>
                  <td className="p-3">{s.cashier ?? "—"}</td>
                  <td className="p-3">{s.methods.length > 1 ? `Split (${s.methods.map(methodLabel).join(", ")})` : s.methods.map(methodLabel).join("") || "—"}</td>
                  <td className="p-3">{s.buyer ?? "—"}</td>
                  <td className="p-3">{ETIMS_LABEL[s.etimsStatus] ?? s.etimsStatus}{s.etimsInvoiceNo ? ` #${s.etimsInvoiceNo}` : ""}</td>
                  <td className="p-3 text-right">{qty(s.items)}</td>
                  <td className={cn("p-3 text-right font-medium whitespace-nowrap", refund && "text-red-700")}>
                    {refund ? "−" : ""}{kes(lineFiltered ? s.matched : s.total)}
                    {refund && <span className="ml-1 text-xs font-normal">refund</span>}
                    {lineFiltered && s.matched !== s.total && <span className="block text-xs font-normal text-muted">of {kes(s.total)}</span>}
                  </td>
                  <td className="p-3 text-right"><Link href={`/app/sales/${s.id}`} className="text-teal underline">Open</Link></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {(page > 1 || list.more) && (
          <div className="flex items-center justify-between border-t border-line p-3 text-sm">
            {page > 1 ? <Link href={href({ page: String(page - 1) })} className="text-teal underline">Newer</Link> : <span />}
            <span className="text-muted">Page {page}</span>
            {list.more ? <Link href={href({ page: String(page + 1) })} className="text-teal underline">Older</Link> : <span />}
          </div>
        )}
      </Card>
    </div>
  );
}

function qty(v: number) {
  return Number.isInteger(v) ? String(v) : v.toFixed(2);
}

function change(now: number, before: number): number | null {
  if (!before) return null;
  return (now - before) / Math.abs(before);
}

function Stat({ label, value, note, change, prevLabel, tone }: { label: string; value: string; note?: string; change?: number | null; prevLabel?: string; tone?: "warn" }) {
  const up = change != null && change >= 0;
  return (
    <Card className="flex flex-col gap-1 p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className={cn("font-display text-2xl font-bold tabular-nums", tone === "warn" && "text-red-700")}>{value}</p>
      {change != null && (
        <p className={cn("inline-flex items-center gap-1 text-xs font-medium", up ? "text-teal" : "text-red-700")} title={prevLabel ? `Compared with ${prevLabel}` : "Compared with the period before"}>
          {up ? <ArrowUpRight size={14} aria-hidden="true" /> : <ArrowDownRight size={14} aria-hidden="true" />}
          {up ? "+" : ""}{(change * 100).toFixed(0)}% vs the period before
        </p>
      )}
      {note && <p className="text-xs text-muted">{note}</p>}
    </Card>
  );
}

function drillHref(r: BreakdownRow, by: GroupBy, href: (e: Record<string, string | undefined>) => string, ownOnly: boolean): string | null {
  switch (by) {
    case "cashier": return r.key && !ownOnly ? href({ cashier: r.key, by: "section" }) : null;
    case "section": return href({ section: r.key, by: "product" });
    case "product": return /^[0-9a-f-]{36}$/.test(r.key) ? href({ product: r.key, by: "day" }) : null;
    case "method": return href({ method: r.key, by: "cashier" });
    case "branch": return href({ branch: r.key, by: "cashier" });
    case "day": return href({ period: undefined, from: r.key, to: r.key, by: "hour" });
    case "hour": return null;
  }
}

function BreakdownTable({ rows, by, costs, drill }: { rows: BreakdownRow[]; by: GroupBy; costs: boolean; drill: (r: BreakdownRow) => string | null }) {
  const isMethod = by === "method";
  if (!rows.length) return <p className="p-6 text-center text-sm text-muted">Nothing to show for these filters.</p>;
  const sum = rows.reduce<Pick<SalesTotals, "net" | "sales" | "refundTotal" | "discounts">>(
    (a, r) => ({ net: a.net + r.net, sales: a.sales + r.sales, refundTotal: a.refundTotal + r.refundTotal, discounts: a.discounts + r.discounts }),
    { net: 0, sales: 0, refundTotal: 0, discounts: 0 },
  );
  return (
    <table className="w-full min-w-[720px] text-left text-sm">
      <thead className="border-y border-line text-muted">
        <tr>
          <th className="p-3">{GROUP_LABEL[by]}</th>
          <th className="p-3 text-right">Sales</th>
          {!isMethod && <th className="p-3 text-right">Items</th>}
          <th className="p-3 text-right">Refunds</th>
          {!isMethod && <th className="p-3 text-right">Discounts</th>}
          <th className="p-3 text-right">Net</th>
          <th className="w-48 p-3">Share</th>
          {costs && !isMethod && <th className="p-3 text-right">Margin</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const link = drill(r);
          return (
            <tr key={r.key} className="border-b border-line last:border-0">
              <td className="p-3 font-medium">{link ? <Link href={link} className="text-teal underline">{r.label}</Link> : r.label}</td>
              <td className="p-3 text-right tabular-nums">{r.sales}</td>
              {!isMethod && <td className="p-3 text-right tabular-nums">{qty(r.items)}</td>}
              <td className={cn("p-3 text-right tabular-nums", r.refundTotal > 0 && "text-red-700")}>{r.refundTotal ? kes(r.refundTotal) : "—"}</td>
              {!isMethod && <td className="p-3 text-right tabular-nums">{r.discounts ? kes(r.discounts) : "—"}</td>}
              <td className="p-3 text-right font-semibold tabular-nums">{kes(r.net)}</td>
              <td className="p-3">
                <div className="flex items-center gap-2">
                  <div className="h-2 flex-1 rounded-full bg-mist" aria-hidden="true"><div className="h-2 rounded-full bg-teal" style={{ width: `${Math.round(r.share * 100)}%` }} /></div>
                  <span className="w-12 text-right text-xs tabular-nums text-muted">{(r.share * 100).toFixed(0)}%</span>
                </div>
              </td>
              {costs && !isMethod && <td className="p-3 text-right tabular-nums">{r.marginPct == null ? <span className="text-muted">—</span> : pct(r.marginPct)}</td>}
            </tr>
          );
        })}
      </tbody>
      {rows.length > 1 && (
        <tfoot className="border-t border-line font-semibold">
          <tr>
            <td className="p-3">Total shown</td>
            {/* A sale can hold several products or sections, so only some groupings add up to a sale count. */}
            <td className="p-3 text-right tabular-nums">{["day", "hour", "cashier", "branch"].includes(by) ? sum.sales : ""}</td>
            {!isMethod && <td className="p-3" />}
            <td className="p-3 text-right tabular-nums">{sum.refundTotal ? kes(sum.refundTotal) : "—"}</td>
            {!isMethod && <td className="p-3 text-right tabular-nums">{sum.discounts ? kes(sum.discounts) : "—"}</td>}
            <td className="p-3 text-right tabular-nums">{kes(sum.net)}</td>
            <td className="p-3" />
            {costs && !isMethod && <td className="p-3" />}
          </tr>
        </tfoot>
      )}
    </table>
  );
}
