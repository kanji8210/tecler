import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { demandRange } from "@tecler/module-analytics";
import { Card } from "@/components/ui/card";
import { kes } from "@/lib/utils";
import { analyticsAccess, CLASS_LABEL, loadPerformance, MODEL_LABEL, pct, qty, scope } from "@/lib/analytics";
import { requirePermission } from "@/lib/session";
import { DemandChart, type DemandPoint } from "../demand-chart";
import { LockedNotice, ScopeBar } from "../scope-bar";
import { RuleForm } from "./rule-form";

export const dynamic = "force-dynamic";

const CHART_DAYS = 60;

function isoDay(offset: number) {
  const now = new Date(Date.now() + 3 * 3_600_000); // Nairobi is UTC+3 all year
  now.setUTCDate(now.getUTCDate() + offset);
  return now.toISOString().slice(0, 10);
}

export default async function ProductInsight({ params, searchParams }: { params: Promise<{ productId: string }>; searchParams: Promise<{ branch?: string }> }) {
  const shop = await requirePermission("analytics.view");
  const { productId } = await params;
  const { branch } = scope(shop, await searchParams);
  if (!branch) notFound();
  const access = analyticsAccess(shop);
  const { report, series } = await loadPerformance(shop, branch.id, 30);
  const p = report.rows.find((r) => r.productId === productId);
  const s = series.find((r) => r.productId === productId);
  if (!p || !s) notFound();

  const actual: DemandPoint[] = s.units.slice(-CHART_DAYS).map((u, i) => ({ date: isoDay(i - CHART_DAYS + 1), units: u, kind: "actual" }));
  const f = access.forecasts ? p.forecast : null;
  const forecast: DemandPoint[] = f
    ? f.daily.map((u, i) => {
        const spread = 1.2816 * f.rmse;
        return { date: isoDay(i + 1), units: u, kind: "forecast", low: Math.max(0, u - spread), high: u + spread };
      })
    : [];
  const next14 = f ? demandRange(f, 14) : null;
  const relative = f?.relativeMae;
  const stockOutDate = p.daysOfCover != null && p.daysOfCover < 120 && p.onHand > 0
    ? new Date(Date.now() + p.daysOfCover * 86_400_000).toLocaleDateString("en-KE", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Nairobi" })
    : null;

  return (
    <div className="flex flex-col gap-6">
      <Link href={`/app/analytics?branch=${branch.id}`} className="inline-flex w-fit items-center gap-1 text-sm font-medium text-teal hover:underline">
        <ArrowLeft size={14} aria-hidden="true" />Product performance
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold">{p.name}</h1>
          <p className="text-sm text-muted">
            {branch.name} · {kes(p.unitPrice)} per {p.unit}
            {p.unitsPeriod > 0 && <> · Grade <span className="font-semibold text-ink">{p.abc}{p.xyz}</span></>}
          </p>
        </div>
      </div>
      <ScopeBar path={`/app/analytics/${productId}`} branches={shop.branches} branchId={branch.id} canRefresh={access.refresh && access.forecasts} forecastsAt={report.forecastsAt} />

      <section aria-label="Key numbers" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="In stock" value={`${qty(p.onHand, 2)} ${p.unit}`} note={stockOutDate ? `Runs out around ${stockOutDate}` : p.onHand <= 0 ? "Out of stock" : "Not selling fast enough to run out soon"} />
        <Stat label="Sold a day" value={qty(p.units28 / 28)} note={`Last 7 days: ${qty(p.units7 / 7)} a day`} />
        {access.costs ? (
          <Stat label="Margin, 30 days" value={pct(p.marginPct)} note={p.gmroi == null ? "Add a cost price to see GMROI" : `GMROI ${qty(p.gmroi, 1)} a year`} />
        ) : (
          <Stat label="Sales, 30 days" value={kes(p.salesPeriod)} note={`${qty(p.unitsPeriod)} ${p.unit} sold`} />
        )}
        <Stat label="Sell-through, 30 days" value={pct(p.sellThrough30)} note="Share of available stock that sold" />
      </section>

      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-lg font-bold">Daily sales{f ? " and forecast" : ""}</h2>
          {next14 && <p className="text-sm">Next 14 days: <span className="font-semibold">{qty(next14.mid, 0)} {p.unit}</span> <span className="text-muted">(likely {qty(next14.low, 0)}–{qty(next14.high, 0)})</span></p>}
        </div>
        <DemandChart points={[...actual, ...forecast]} unit={p.unit} />
        {!access.forecasts && <LockedNotice feature="Forecasts" />}
        {access.forecasts && !f && <p className="text-sm text-muted">No forecast yet. A product needs 4 weeks of sales in this branch before TECLER can forecast it.</p>}
        {f && (
          <dl className="grid gap-3 rounded-xl bg-mist/60 p-4 text-sm sm:grid-cols-3">
            <div><dt className="text-muted">How it sells</dt><dd className="font-medium">{CLASS_LABEL[f.demandClass] ?? f.demandClass}</dd></div>
            <div><dt className="text-muted">Model chosen</dt><dd className="font-medium">{MODEL_LABEL[f.model] ?? f.model}</dd></div>
            <div>
              <dt className="text-muted">Accuracy on the last 4 weeks</dt>
              <dd className="font-medium">
                Off by {qty(f.mae)} {p.unit} a day
                {relative != null && relative < 0.98 && <> · {Math.round((1 - relative) * 100)}% better than a plain average</>}
              </dd>
            </div>
            {f.confidence === "low" && <p className="sm:col-span-3 text-xs text-muted">Based on {f.historyDays} days of sales. Forecasts get steadier after 8 weeks.</p>}
          </dl>
        )}
      </Card>

      <Card className="flex flex-col gap-4">
        <div>
          <h2 className="font-display text-lg font-bold">Reorder</h2>
          <p className="text-sm text-muted">When stock reaches the minimum, order enough to bring it back to the maximum. Leave min and max blank to let TECLER work them out from the forecast and lead time.</p>
        </div>
        {!access.reorder ? (
          <LockedNotice feature="Reorder suggestions" />
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-4">
              <Stat small label="Minimum" value={qty(p.reorder.min, 0)} note={p.reorder.source === "rule" ? "From your rule" : "From the forecast"} />
              <Stat small label="Maximum" value={qty(p.reorder.max, 0)} note={`${p.reorder.coverDays} days of sales`} />
              <Stat small label="Order now" value={p.reorder.due ? `${qty(p.reorder.quantity, 0)} ${p.unit}` : "Not yet"} note={p.reorder.due ? (p.reorder.estCost != null && access.costs ? `About ${kes(p.reorder.estCost)}` : "Stock is at or below the minimum") : p.reorder.orderInDays != null ? `Order in about ${p.reorder.orderInDays} days` : "Not selling"} />
              <Stat small label="Lead time" value={`${p.reorder.leadTimeDays} days`} note={p.reorder.supplier ?? "No supplier set"} />
            </div>
            {access.rules ? (
              <RuleForm productId={p.productId} branchId={branch.id} rule={p.rule} />
            ) : (
              <p className="text-xs text-muted">A manager can change the reorder rule.</p>
            )}
          </>
        )}
      </Card>
    </div>
  );
}

function Stat({ label, value, note, small }: { label: string; value: string; note: string; small?: boolean }) {
  return (
    <div className={small ? "rounded-xl border border-line p-3" : "flex flex-col gap-1 rounded-2xl border border-line bg-white p-5"}>
      <p className="text-sm text-muted">{label}</p>
      <p className={small ? "text-lg font-semibold tabular-nums" : "font-display text-2xl font-bold tabular-nums"}>{value}</p>
      <p className="text-xs text-muted">{note}</p>
    </div>
  );
}
