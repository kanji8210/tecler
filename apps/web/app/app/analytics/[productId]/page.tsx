import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { addDays, nairobiToday } from "@tecler/module-analytics";
import { DemandChart, Grade, NotMigrated, UpgradeNote } from "@/components/analytics";
import { Card } from "@/components/ui/card";
import { cover, fmt, lasts, loadAnalytics, NOT_MIGRATED, pct, shortDay } from "@/lib/analytics";
import { requirePermission } from "@/lib/session";
import { kes } from "@/lib/utils";
import { RuleForm } from "../rule-form";

export const dynamic = "force-dynamic";

const MODEL_LABEL: Record<string, string> = {
  seasonal_mean: "same weekday average",
  ets: "exponential smoothing with a weekly pattern",
  croston: "Croston (for patchy sales)",
  tsb: "TSB (for patchy sales)",
};

export default async function ProductAnalytics({
  params, searchParams,
}: { params: Promise<{ productId: string }>; searchParams: Promise<{ branch?: string }> }) {
  const shop = await requirePermission("analytics.view");
  const { productId } = await params;
  const { branch } = await searchParams;
  const view = await loadAnalytics(shop, branch);
  if (view === NOT_MIGRATED) return <NotMigrated />;
  const r = view?.rows.find((x) => x.productId === productId);
  if (!view || !r) notFound();

  const today = nairobiToday();
  const f = r.forecast;
  const spread = f ? 1.2816 * f.sigma : 0;
  const summary = [
    `sells about ${fmt(r.velocity28, 1)} a day`,
    r.onHand <= 0 ? "out of stock" : r.daysOfCover != null ? `${cover(r.daysOfCover).toLowerCase()} of stock left` : "not selling at the moment",
    r.suggestion ? `reorder ${fmt(r.suggestion.quantity)} ${r.suggestion.orderBy <= today ? "today" : `by ${shortDay(r.suggestion.orderBy)}`}` : null,
  ].filter(Boolean).join(", ");

  const stats: [string, string, string?][] = [
    ["Per day, last 7 days", fmt(r.velocity7, 1), r.trend != null ? `${r.trend >= 0 ? "+" : "−"}${pct(Math.abs(r.trend))} vs 28 days` : undefined],
    ["Per day, last 28 days", fmt(r.velocity28, 1)],
    ["Sales, 30 days", kes(r.revenue30), `${fmt(r.units30)} ${r.unit}`],
    ["Sell-through, 30 days", pct(r.sellThrough30)],
    ["In stock", `${fmt(r.onHand, 1)} ${r.unit}`, r.onHand < 0 ? "More sold than received: record deliveries" : lasts(r.onHand, r.daysOfCover)],
    ["Last sold", r.lastSoldDay ? (r.lastSoldDay === today ? "Today" : shortDay(r.lastSoldDay)) : "Never", r.dead ? `No sale for ${r.dead}+ days` : undefined],
  ];
  if (view.showCost) {
    stats.push(["Gross margin, 90 days", pct(r.grossMargin), r.grossProfit90 != null ? `${kes(r.grossProfit90)} profit` : "Add a cost price"]);
    stats.push(["GMROI, per year", r.gmroi == null ? "—" : fmt(r.gmroi, 2), view.shopGmroi != null ? `Shop average ${fmt(view.shopGmroi, 2)}` : undefined]);
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <Link href={`/app/analytics?branch=${view.branchId}`} className="inline-flex items-center gap-1 text-sm text-teal underline"><ArrowLeft size={14} aria-hidden="true" /> Product performance</Link>
      <header>
        <p className="text-sm text-muted">{view.branchName}</p>
        <h1 className="flex flex-wrap items-center gap-3 font-display text-3xl font-bold">{r.name} <Grade abc={r.abc} xyz={r.xyz} /></h1>
        <p className="mt-2 text-base">{r.name}: {summary}.</p>
      </header>

      {!view.advanced && <UpgradeNote />}

      <section aria-label="Numbers" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map(([label, value, note]) => (
          <Card key={label} className="p-5">
            <p className="text-sm text-muted">{label}</p>
            <p className="mt-1 font-display text-2xl font-bold">{value}</p>
            {note && <p className="mt-1 text-sm text-muted">{note}</p>}
          </Card>
        ))}
      </section>

      <Card>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-lg font-bold">Units sold per day</h2>
          {f ? (
            <p className="text-sm">Next 7 days: likely <strong>{fmt(f.nextWeek.low)} to {fmt(f.nextWeek.high)}</strong> {r.unit} (best guess {fmt(f.nextWeek.mid)})</p>
          ) : view.advanced ? (
            <p className="text-sm text-muted">Forecast starts after 8 weeks of sales ({r.historyDays} days so far).</p>
          ) : null}
        </div>
        <div className="mt-4">
          <DemandChart
            history={r.recent}
            startDay={addDays(today, -(r.recent.length - 1))}
            forecast={f ? { mid: f.daily, low: f.daily.map((v) => Math.max(0, v - spread)), high: f.daily.map((v) => v + spread) } : null}
          />
        </div>
        {f && <p className="mt-2 text-xs text-muted">Model: {MODEL_LABEL[f.model] ?? f.model}, picked because it was most accurate over the last 4 weeks (off by {fmt(f.mae, 1)} {r.unit} a day on average). Shaded band: 80% range.</p>}
      </Card>

      {view.advanced && (
        <Card>
          <h2 className="font-display text-lg font-bold">Reordering</h2>
          {r.suggestion ? (
            <p className="mt-2 rounded-lg bg-amber/15 p-3 text-sm">
              Order <strong>{fmt(r.suggestion.quantity)} {r.unit}</strong>{r.suggestion.supplier ? ` from ${r.suggestion.supplier}` : ""} by <strong>{r.suggestion.orderBy <= today ? "today" : shortDay(r.suggestion.orderBy)}</strong>.
              {" "}Reorder point {fmt(r.suggestion.reorderPoint, 1)} {r.unit} ({r.suggestion.leadTimeDays}-day delivery plus safety stock).
            </p>
          ) : (
            <p className="mt-2 text-sm text-muted">No need to reorder in the next few days.</p>
          )}
          {view.canEditRules ? (
            <div className="mt-4"><RuleForm productId={r.productId} branchId={view.branchId} unit={r.unit} rule={r.rule} /></div>
          ) : r.rule ? (
            <p className="mt-3 text-sm">Rule: reorder at {r.rule.minQty ?? "forecast"}, up to {r.rule.maxQty ?? "a week's cover"}, {r.rule.leadTimeDays}-day delivery.</p>
          ) : null}
        </Card>
      )}
    </div>
  );
}
