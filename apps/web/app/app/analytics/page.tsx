import Link from "next/link";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import type { ProductPerformance } from "@tecler/module-analytics";
import { BranchPicker, Grade, NotMigrated, Sparkline, UpgradeNote } from "@/components/analytics";
import { Card } from "@/components/ui/card";
import { fmt, lasts, loadAnalytics, NOT_MIGRATED, pct } from "@/lib/analytics";
import { requirePermission } from "@/lib/session";
import { cn, kes } from "@/lib/utils";

export const dynamic = "force-dynamic";

type Sort = "revenue" | "velocity" | "cover" | "margin" | "gmroi" | "name";
type View = "all" | "dead";

const SORTS: Record<Sort, (a: ProductPerformance, b: ProductPerformance) => number> = {
  revenue: (a, b) => b.revenue30 - a.revenue30,
  velocity: (a, b) => b.velocity28 - a.velocity28,
  cover: (a, b) => (a.daysOfCover ?? Infinity) - (b.daysOfCover ?? Infinity),
  margin: (a, b) => (b.grossMargin ?? -Infinity) - (a.grossMargin ?? -Infinity),
  gmroi: (a, b) => (b.gmroi ?? -Infinity) - (a.gmroi ?? -Infinity),
  name: (a, b) => a.name.localeCompare(b.name),
};

export default async function Performance({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const shop = await requirePermission("analytics.view");
  const sp = await searchParams;
  const view = await loadAnalytics(shop, sp.branch);
  if (view === NOT_MIGRATED) return <NotMigrated />;
  if (!view) return <p className="text-muted">You are not assigned to a branch yet.</p>;

  const tab: View = sp.view === "dead" ? "dead" : "all";
  const sort: Sort = (sp.sort as Sort) in SORTS ? (sp.sort as Sort) : tab === "dead" ? "name" : "revenue";
  const grade = sp.grade?.toUpperCase();
  const q = sp.q?.trim().toLowerCase();

  let rows = view.rows;
  if (tab === "dead") rows = rows.filter((r) => r.dead != null);
  if (grade) rows = rows.filter((r) => `${r.abc}${r.xyz ?? ""}`.startsWith(grade));
  if (q) rows = rows.filter((r) => r.name.toLowerCase().includes(q));
  rows = [...rows].sort(SORTS[sort]);

  const all = view.rows;
  const deadValue = all.filter((r) => r.dead).reduce((s, r) => s + r.onHand * (r.unitPrice || 0), 0);
  const revenue30 = all.reduce((s, r) => s + r.revenue30, 0);
  const aCount = all.filter((r) => r.abc === "A").length;
  const runningOut = all.filter((r) => r.onHand <= 0 || (r.daysOfCover != null && r.daysOfCover < 7)).length;

  const link = (over: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const merged = { branch: sp.branch, view: tab === "dead" ? "dead" : undefined, grade: sp.grade, sort: sp.sort, q: sp.q, ...over };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    return `/app/analytics?${p}`;
  };
  const SortHead = ({ id, children, className }: { id: Sort; children: React.ReactNode; className?: string }) => (
    <th className={cn("p-3", className)} aria-sort={sort === id ? (id === "name" || id === "cover" ? "ascending" : "descending") : undefined}>
      <Link href={link({ sort: id })} className={cn("hover:text-ink", sort === id && "font-semibold text-ink")}>{children}</Link>
    </th>
  );

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted">{view.branchName} · last 30 days unless stated</p>
          <h1 className="font-display text-3xl font-bold">Product performance</h1>
        </div>
        <BranchPicker branches={shop.branches} current={view.branchId} path="/app/analytics" />
      </header>

      {!view.advanced && <UpgradeNote />}

      <section aria-label="Summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-5"><p className="text-sm text-muted">Sales, 30 days</p><p className="mt-1 font-display text-3xl font-bold">{kes(revenue30)}</p></Card>
        <Card className="p-5"><p className="text-sm text-muted">Grade A products</p><p className="mt-1 font-display text-3xl font-bold">{aCount}</p><p className="mt-1 text-sm text-muted">make 80% of revenue</p></Card>
        <Card className="p-5"><p className="text-sm text-muted">Out or out within a week</p><p className="mt-1 font-display text-3xl font-bold">{runningOut}</p>
          {view.advanced && <Link href={`/app/analytics/reorder?branch=${view.branchId}`} className="mt-1 inline-block text-sm text-teal underline">Reorder list</Link>}</Card>
        <Card className="p-5">
          {view.showCost ? (
            <><p className="text-sm text-muted">Shop GMROI (per year)</p><p className="mt-1 font-display text-3xl font-bold">{view.shopGmroi == null ? "—" : fmt(view.shopGmroi, 2)}</p><p className="mt-1 text-sm text-muted">KES profit per KES of stock</p></>
          ) : (
            <><p className="text-sm text-muted">Dead stock (at selling price)</p><p className="mt-1 font-display text-3xl font-bold">{kes(deadValue)}</p></>
          )}
        </Card>
      </section>

      <Card className="flex flex-col gap-4 p-0">
        <div className="flex flex-wrap items-center gap-3 p-4 pb-0">
          <nav aria-label="Report" className="flex gap-1 rounded-lg bg-mist p-1">
            <Link href={link({ view: undefined, sort: undefined })} aria-current={tab === "all" ? "page" : undefined} className={cn("rounded-md px-3 py-1.5 text-sm", tab === "all" ? "bg-white font-semibold shadow-sm" : "text-muted")}>All products</Link>
            <Link href={link({ view: "dead", sort: undefined })} aria-current={tab === "dead" ? "page" : undefined} className={cn("rounded-md px-3 py-1.5 text-sm", tab === "dead" ? "bg-white font-semibold shadow-sm" : "text-muted")}>Dead stock</Link>
          </nav>
          <nav aria-label="Grade" className="flex flex-wrap gap-1 text-sm">
            {["", "A", "B", "C", ...(view.advanced ? ["AX", "CZ"] : [])].map((g) => (
              <Link key={g || "all"} href={link({ grade: g || undefined })} className={cn("rounded-full border px-2.5 py-1", (sp.grade ?? "") === g ? "border-teal bg-teal text-white" : "border-line hover:bg-mist")}>{g || "All grades"}</Link>
            ))}
          </nav>
          <form action="/app/analytics" className="ml-auto">
            {sp.branch && <input type="hidden" name="branch" value={sp.branch} />}
            {tab === "dead" && <input type="hidden" name="view" value="dead" />}
            <label className="sr-only" htmlFor="q">Search products</label>
            <input id="q" name="q" defaultValue={sp.q} placeholder="Search products" className="min-h-10 rounded-lg border border-line bg-white px-3 text-sm" />
          </form>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-left text-sm">
            <thead className="border-y border-line text-muted">
              <tr>
                <SortHead id="name">Product</SortHead>
                <th className="p-3">Grade</th>
                <th className="p-3">Last 8 weeks</th>
                <SortHead id="velocity" className="text-right">Per day (28d)</SortHead>
                <SortHead id="revenue" className="text-right">Sales</SortHead>
                {view.showCost && <SortHead id="margin" className="text-right">Margin</SortHead>}
                {view.showCost && <SortHead id="gmroi" className="text-right">GMROI</SortHead>}
                <th className="p-3 text-right">Sell-through</th>
                <th className="p-3 text-right">In stock</th>
                <SortHead id="cover" className="text-right">Lasts</SortHead>
                {view.advanced && <th className="p-3 text-right">Next 7 days</th>}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr><td colSpan={11} className="p-6 text-center text-muted">{tab === "dead" ? "No dead stock. Everything on the shelf sold in the last 60 days." : "No products match."}</td></tr>
              )}
              {rows.map((r) => (
                <tr key={r.productId} className="border-b border-line last:border-0 hover:bg-mist/60">
                  <td className="p-3">
                    <Link href={`/app/analytics/${r.productId}?branch=${view.branchId}`} className="font-medium hover:underline">{r.name}</Link>
                    {r.dead && <span className="ml-2 rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">No sale {r.dead}+ days</span>}
                  </td>
                  <td className="p-3"><Grade abc={r.abc} xyz={r.xyz} /></td>
                  <td className="p-3"><Sparkline values={r.recent} label={`${r.name}: ${fmt(r.recent.reduce((a, b) => a + b, 0))} ${r.unit} sold in 8 weeks`} /></td>
                  <td className="p-3 text-right tabular-nums">
                    {fmt(r.velocity28, 1)}
                    {r.trend != null && Math.abs(r.trend) >= 0.15 && (
                      <span className={cn("ml-1 inline-flex items-center text-xs", r.trend > 0 ? "text-teal" : "text-red-700")} title={`${r.trend > 0 ? "Up" : "Down"} ${pct(Math.abs(r.trend))} this week`}>
                        {r.trend > 0 ? <ArrowUpRight size={12} aria-hidden="true" /> : <ArrowDownRight size={12} aria-hidden="true" />}{pct(Math.abs(r.trend))}
                      </span>
                    )}
                  </td>
                  <td className="p-3 text-right tabular-nums">{kes(r.revenue30)}</td>
                  {view.showCost && <td className="p-3 text-right tabular-nums">{pct(r.grossMargin)}</td>}
                  {view.showCost && (
                    <td className={cn("p-3 text-right tabular-nums", r.gmroi != null && r.gmroi < 1 && "font-semibold text-red-700")}>
                      {r.gmroi == null ? "—" : fmt(r.gmroi, 2)}
                    </td>
                  )}
                  <td className="p-3 text-right tabular-nums">{pct(r.sellThrough30)}</td>
                  <td className={cn("p-3 text-right tabular-nums", r.onHand < 0 && "text-red-700")} title={r.onHand < 0 ? "More sold than received: record deliveries to fix" : undefined}>{fmt(r.onHand, 1)} {r.unit}</td>
                  <td className={cn("p-3 text-right", (r.onHand <= 0 || (r.daysOfCover != null && r.daysOfCover < 7)) && "font-semibold text-red-700")}>{lasts(r.onHand, r.daysOfCover)}</td>
                  {view.advanced && (
                    <td className="p-3 text-right tabular-nums">
                      {r.forecast ? `${fmt(r.forecast.nextWeek.low)}–${fmt(r.forecast.nextWeek.high)}` : <span className="text-muted" title="Forecasts start after 8 weeks of sales">—</span>}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <p className="text-xs text-muted">
        Grades: A, B, C rank products by sales (top 80%, next 15%, last 5%){view.advanced ? "; X, Y, Z show how steady weekly demand is" : ""}.
        {view.showCost && " GMROI is yearly gross profit per shilling of stock at cost; under 1 means the item earns less than it ties up. Margins use today's cost price."}
        {view.advanced && " Forecasts start once a product has 8 weeks of sales and show an 80% range."}
      </p>
    </div>
  );
}
