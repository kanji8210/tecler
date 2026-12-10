import Link from "next/link";
import { ArrowDownRight, ArrowRight, ArrowUpRight, PackageX, ShoppingBasket } from "lucide-react";
import type { Performance } from "@tecler/module-analytics/server";
import { Card } from "@/components/ui/card";
import { cn, kes } from "@/lib/utils";
import { analyticsAccess, loadPerformance, pct, qty, scope, shortKes } from "@/lib/analytics";
import { requirePermission } from "@/lib/session";
import { LockedNotice, ScopeBar } from "./scope-bar";

export const dynamic = "force-dynamic";

const GRADES = ["A", "B", "C"] as const;
const STEADINESS = ["X", "Y", "Z"] as const;
const GRADE_HELP: Record<string, string> = {
  AX: "Best sellers, steady. Never run out.",
  AY: "Best sellers, seasonal. Stock up before busy days.",
  AZ: "Best sellers, unpredictable. Keep extra stock.",
  BX: "Middle sellers, steady.",
  BY: "Middle sellers, seasonal.",
  BZ: "Middle sellers, unpredictable.",
  CX: "Small sellers, steady. Order small amounts.",
  CY: "Small sellers, seasonal.",
  CZ: "Small sellers, unpredictable. Order only on demand, or drop.",
};

type Search = { branch?: string; period?: string; view?: string; grade?: string };

export default async function Performance({ searchParams }: { searchParams: Promise<Search> }) {
  const shop = await requirePermission("analytics.view");
  const params = await searchParams;
  const { branch, period } = scope(shop, params);
  const access = analyticsAccess(shop);

  if (!branch) {
    return <Card><p className="text-sm text-muted">You are not assigned to a branch yet. Ask the owner to add you to one.</p></Card>;
  }
  const { report } = await loadPerformance(shop, branch.id, period);
  const view = params.view === "dead" ? "dead" : "all";
  const grade = params.grade && /^[ABC][XYZ]$/.test(params.grade) ? params.grade : null;

  let list: Performance[] = report.rows;
  if (view === "dead") list = list.filter((p) => p.dead).sort((a, b) => (b.stockValue ?? b.onHand) - (a.stockValue ?? a.onHand));
  else {
    if (grade) list = list.filter((p) => `${p.abc}${p.xyz}` === grade && p.unitsPeriod > 0);
    list = [...list].sort((a, b) => b.salesPeriod - a.salesPeriod || a.name.localeCompare(b.name));
  }
  const base = { branch: branch.id, period: String(period) };
  const link = (p: Record<string, string>) => `/app/analytics?${new URLSearchParams({ ...base, ...p })}`;
  const sold = report.rows.filter((p) => p.unitsPeriod > 0).length;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-3xl font-bold">Product performance</h1>
        <p className="text-sm text-muted">{branch.name} · last {period} days, today included. Margins leave out VAT and assume cost prices include it, like selling prices.</p>
      </div>
      <ScopeBar path="/app/analytics" branches={shop.branches} branchId={branch.id} period={period} canRefresh={access.refresh && access.forecasts} forecastsAt={report.forecastsAt} />
      {!access.forecasts && <LockedNotice feature="Forecasts and reorder suggestions" />}

      <section aria-label="Totals" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
        <Tile label={`Sales, ${period} days`} value={shortKes(report.totals.sales)} note={`${sold} of ${report.rows.length} products sold`} />
        {access.costs && (
          <Tile label="Gross profit" value={report.totals.grossProfit == null ? "—" : shortKes(report.totals.grossProfit)} note={report.totals.grossProfit == null ? "Add cost prices to see profit" : "Excluding VAT, at current cost prices"} />
        )}
        {access.costs && <Tile label="Stock value at cost" value={report.totals.stockValue == null ? "—" : shortKes(report.totals.stockValue)} note="What is on the shelf now" />}
        <Tile
          label="Dead stock"
          value={access.costs && report.totals.deadStockValue != null ? shortKes(report.totals.deadStockValue) : String(report.totals.deadCount)}
          note={`${report.totals.deadCount} product${report.totals.deadCount === 1 ? "" : "s"} with stock and no sale in 60 days`}
          href={link({ view: "dead" })}
        />
        {access.reorder && (
          <Tile label="Products to reorder" value={String(report.totals.reorderNow)} note="At or below their minimum" href={`/app/analytics/reorder?branch=${branch.id}`} />
        )}
      </section>

      <div className="flex flex-col gap-6">
        <Card className="grid gap-6 lg:grid-cols-[22rem_1fr] lg:items-center">
          <table className="w-full table-fixed text-center text-sm">
            <caption className="sr-only">Number of products in each grade</caption>
            <thead>
              <tr><th className="w-20" /><th scope="col" className="pb-1 font-semibold">A</th><th scope="col" className="pb-1 font-semibold">B</th><th scope="col" className="pb-1 font-semibold">C</th></tr>
            </thead>
            <tbody>
              {STEADINESS.map((x) => (
                <tr key={x}>
                  <th scope="row" className="pr-2 text-left text-xs font-medium text-muted">{x === "X" ? "X steady" : x === "Y" ? "Y seasonal" : "Z erratic"}</th>
                  {GRADES.map((a) => {
                    const g = `${a}${x}` as const;
                    const n = report.matrix[g];
                    const active = grade === g;
                    return (
                      <td key={g} className="p-0.5">
                        <Link
                          href={active ? link({}) : link({ grade: g })}
                          title={GRADE_HELP[g]}
                          aria-label={`${g}: ${n} products. ${GRADE_HELP[g]}`}
                          className={cn(
                            "flex min-h-12 flex-col items-center justify-center rounded-lg border text-base font-semibold",
                            active ? "border-teal bg-teal text-white" : n ? "border-line bg-mist hover:border-teal" : "border-dashed border-line text-muted",
                          )}
                        >
                          {n}
                          <span className={cn("text-[10px] font-medium", active ? "text-white/80" : "text-muted")}>{g}</span>
                        </Link>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex flex-col gap-2">
            <h2 className="font-display text-lg font-bold">Grades</h2>
            <p className="text-sm text-muted">Columns rank products by sales: A makes about 80% of sales, B the next 15%, C the rest. Rows show how steady weekly sales are. Click a square to list its products.</p>
            <p className="text-sm">
              {grade ? <><span className="font-semibold">{grade}:</span> {GRADE_HELP[grade]}</> : <><span className="font-semibold">AX</span> items are the ones never to run out of. <span className="font-semibold">CZ</span> items are candidates to order only on demand, or to drop.</>}
            </p>
          </div>
        </Card>

        <Card className="flex flex-col gap-3 p-0">
          <div className="flex flex-wrap items-center gap-2 px-6 pt-5">
            <Link href={link({})} className={cn("rounded-full px-3 py-1 text-sm font-medium", view === "all" && !grade ? "bg-teal text-white" : "bg-mist text-muted")}>All products</Link>
            <Link href={link({ view: "dead" })} className={cn("inline-flex items-center gap-1 rounded-full px-3 py-1 text-sm font-medium", view === "dead" ? "bg-teal text-white" : "bg-mist text-muted")}>
              <PackageX size={14} aria-hidden="true" />Dead stock ({report.totals.deadCount})
            </Link>
            {grade && <span className="rounded-full bg-teal px-3 py-1 text-sm font-medium text-white">Grade {grade}</span>}
            {access.reorder && (
              <Link href={`/app/analytics/reorder?branch=${branch.id}`} className="ml-auto inline-flex items-center gap-1 text-sm font-semibold text-teal hover:underline">
                <ShoppingBasket size={14} aria-hidden="true" />Reorder list
              </Link>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-left text-sm">
              <thead className="border-y border-line bg-mist/60 text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="p-3 pl-6">Product</th>
                  <th className="p-3">Grade</th>
                  <th className="p-3 text-right">Sold a day</th>
                  <th className="p-3 text-right">Sales</th>
                  {access.costs && <th className="p-3 text-right">Margin</th>}
                  {access.costs && <th className="p-3 text-right" title="Gross margin return on stock, per year">GMROI</th>}
                  <th className="p-3 text-right" title="Sold ÷ (sold + in stock), last 30 days">Sell-through</th>
                  <th className="p-3 text-right">In stock</th>
                  <th className="p-3 text-right">Days left</th>
                  {access.forecasts && <th className="p-3 text-right">Next 7 days</th>}
                  <th className="p-3 pr-6">Status</th>
                </tr>
              </thead>
              <tbody>
                {list.length === 0 && (
                  <tr><td colSpan={11} className="p-8 text-center text-muted">{view === "dead" ? "No dead stock. Everything with stock sold in the last 60 days." : "No products match."}</td></tr>
                )}
                {list.map((p) => (
                  <tr key={p.productId} className="border-b border-line last:border-0 hover:bg-mist/40">
                    <td className="min-w-40 p-3 pl-6 font-medium">
                      <Link href={`/app/analytics/${p.productId}?branch=${branch.id}`} className="hover:text-teal hover:underline">{p.name}</Link>
                    </td>
                    <td className="p-3"><span className="rounded bg-mist px-1.5 py-0.5 text-xs font-semibold">{p.unitsPeriod > 0 ? `${p.abc}${p.xyz}` : "—"}</span></td>
                    <td className="p-3 text-right tabular-nums"><Rate p={p} /></td>
                    <td className="p-3 text-right tabular-nums">{kes(p.salesPeriod)}</td>
                    {access.costs && <td className="p-3 text-right tabular-nums">{pct(p.marginPct)}</td>}
                    {access.costs && <td className="p-3 text-right tabular-nums">{p.gmroi == null ? "—" : qty(p.gmroi, 1)}</td>}
                    <td className="p-3 text-right tabular-nums">{pct(p.sellThrough30)}</td>
                    <td className="p-3 text-right tabular-nums">{qty(p.onHand, 2)} <span className="text-muted">{p.unit}</span></td>
                    <td className="p-3 text-right tabular-nums">{p.daysOfCover == null ? "—" : p.daysOfCover > 365 ? "365+" : p.daysOfCover < 1 ? "<1" : qty(p.daysOfCover, 0)}</td>
                    {access.forecasts && (
                      <td className="p-3 text-right tabular-nums">
                        {p.forecast ? <span title={`80% likely between ${qty(p.forecast.next7.low, 0)} and ${qty(p.forecast.next7.high, 0)}`}>{qty(p.forecast.next7.low, 0)}–{qty(p.forecast.next7.high, 0)}</span> : <span className="text-muted">—</span>}
                      </td>
                    )}
                    <td className="p-3 pr-6"><Status p={p} showReorder={access.reorder} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {access.forecasts && <p className="px-6 pb-5 text-xs text-muted">Next 7 days shows the range sales will fall in 4 times out of 5. Products need 4 weeks of sales before they get a forecast.</p>}
        </Card>
      </div>
    </div>
  );
}

function Tile({ label, value, note, href }: { label: string; value: string; note: string; href?: string }) {
  const body = (
    <>
      <p className="text-sm text-muted">{label}</p>
      <p className="font-display text-3xl font-bold tabular-nums">{value}</p>
      <p className="text-xs text-muted">{note}</p>
    </>
  );
  return href ? (
    <Link href={href} className="flex flex-col gap-1 rounded-2xl border border-line bg-white p-5 hover:border-teal">{body}</Link>
  ) : (
    <div className="flex flex-col gap-1 rounded-2xl border border-line bg-white p-5">{body}</div>
  );
}

function Rate({ p }: { p: Performance }) {
  const rate = p.units28 / 28;
  if (rate === 0 && p.units7 === 0) return <span className="text-muted">0</span>;
  const t = p.trend;
  const Icon = t == null || Math.abs(t) < 0.15 ? ArrowRight : t > 0 ? ArrowUpRight : ArrowDownRight;
  const words = t == null ? "" : Math.abs(t) < 0.15 ? "steady" : t > 0 ? `up ${Math.round(t * 100)}% this week` : `down ${Math.round(-t * 100)}% this week`;
  return (
    <span className="inline-flex items-center gap-1" title={`28-day average. Last 7 days: ${qty(p.units7 / 7)} a day (${words}).`}>
      {qty(rate)}
      <Icon size={14} aria-label={words} className="text-muted" />
    </span>
  );
}

function Status({ p, showReorder }: { p: Performance; showReorder: boolean }) {
  if (p.dead) return <Badge tone="bad">Dead stock</Badge>;
  if (p.onHand <= 0 && p.dailyRate > 0) return <Badge tone="bad">Out of stock</Badge>;
  if (showReorder && p.reorder.due) return <Badge tone="warn">Reorder now</Badge>;
  if (showReorder && p.reorder.orderInDays != null && p.reorder.orderInDays <= 3) return <Badge tone="warn">Reorder in {p.reorder.orderInDays} d</Badge>;
  if (p.daysOfCover != null && p.daysOfCover > 180 && p.onHand > 0) return <Badge tone="neutral">Overstocked</Badge>;
  return <Badge tone="good">OK</Badge>;
}

function Badge({ tone, children }: { tone: "good" | "warn" | "bad" | "neutral"; children: React.ReactNode }) {
  const cls = {
    good: "bg-emerald-50 text-emerald-800 ring-emerald-200",
    warn: "bg-amber-50 text-amber-900 ring-amber-300",
    bad: "bg-red-50 text-red-800 ring-red-200",
    neutral: "bg-mist text-muted ring-line",
  }[tone];
  const dot = { good: "●", warn: "▲", bad: "■", neutral: "○" }[tone];
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ring-1", cls)}>
      <span aria-hidden="true">{dot}</span>{children}
    </span>
  );
}
