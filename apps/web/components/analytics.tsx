import Link from "next/link";
import { cn } from "@/lib/utils";

/** ABC × XYZ grade, e.g. "AX". A = top sellers by revenue, X = steady demand. */
export function Grade({ abc, xyz }: { abc: "A" | "B" | "C"; xyz: "X" | "Y" | "Z" | null }) {
  const tone = abc === "A" ? "bg-teal text-white" : abc === "B" ? "bg-teal/15 text-teal-deep" : "bg-mist text-muted";
  const title = `${abc === "A" ? "Top 80% of revenue" : abc === "B" ? "Next 15% of revenue" : "Last 5% of revenue"}${
    xyz ? `, ${xyz === "X" ? "steady" : xyz === "Y" ? "variable" : "erratic"} demand` : ""
  }`;
  return (
    <span title={title} className={cn("inline-flex min-w-9 justify-center rounded-md px-1.5 py-0.5 font-display text-xs font-bold", tone)}>
      {abc}
      {xyz ?? ""}
    </span>
  );
}

/** Small bar chart of daily units, oldest first. */
export function Sparkline({ values, label, className }: { values: number[]; label: string; className?: string }) {
  const max = Math.max(1, ...values);
  const w = 112;
  const h = 28;
  const bw = w / Math.max(1, values.length);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} role="img" aria-label={label} className={className}>
      {values.map((v, i) => {
        const bh = v > 0 ? Math.max(1.5, (v / max) * h) : 0;
        return <rect key={i} x={i * bw} y={h - bh} width={Math.max(0.6, bw - 0.6)} height={bh} rx={0.4} className={i >= values.length - 7 ? "fill-teal" : "fill-teal/35"} />;
      })}
    </svg>
  );
}

/**
 * Daily units sold (bars) followed by the forecast (amber line inside its 80% band).
 * History and forecast share the same scale so the hand-over reads at a glance.
 */
export function DemandChart({
  history, forecast, startDay,
}: {
  history: number[];
  forecast: { mid: number[]; low: number[]; high: number[] } | null;
  startDay: string;
}) {
  const all = [...history, ...(forecast ? forecast.high : [])];
  const max = Math.max(1, ...all) * 1.1;
  const n = history.length + (forecast?.mid.length ?? 0);
  const W = 720;
  const H = 200;
  const padL = 32;
  const padB = 22;
  const plotW = W - padL - 8;
  const plotH = H - padB - 8;
  const x = (i: number) => padL + (i / n) * plotW;
  const y = (v: number) => 8 + plotH - (v / max) * plotH;
  const bw = plotW / n;
  const ticks = [0, max / 2, max].map((v) => Math.round(v));
  const f0 = history.length;
  const line = (vals: number[]) => vals.map((v, i) => `${i === 0 ? "M" : "L"}${x(f0 + i) + bw / 2},${y(v)}`).join(" ");
  const band = forecast
    ? `${forecast.high.map((v, i) => `${i === 0 ? "M" : "L"}${x(f0 + i) + bw / 2},${y(v)}`).join(" ")} ${forecast.low
        .map((v, i) => `L${x(f0 + forecast.low.length - 1 - i) + bw / 2},${y(forecast.low[forecast.low.length - 1 - i]!)}`)
        .join(" ")} Z`
    : "";
  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full min-w-[480px]" role="img"
        aria-label={`Units sold per day over ${history.length} days${forecast ? ` and forecast for the next ${forecast.mid.length} days` : ""}`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W - 8} y1={y(t)} y2={y(t)} className="stroke-line" strokeWidth={1} />
            <text x={padL - 6} y={y(t) + 4} textAnchor="end" className="fill-muted text-[10px]">{t}</text>
          </g>
        ))}
        {history.map((v, i) => (
          <rect key={i} x={x(i) + 0.5} y={y(v)} width={Math.max(0.8, bw - 1)} height={Math.max(0, y(0) - y(v))} className="fill-teal/70" />
        ))}
        {forecast && (
          <>
            <line x1={x(f0)} x2={x(f0)} y1={8} y2={y(0)} className="stroke-muted" strokeDasharray="3 3" />
            <path d={band} className="fill-amber/25" />
            <path d={line(forecast.mid)} className="fill-none stroke-amber" strokeWidth={2.5} />
            <text x={x(f0) + 4} y={18} className="fill-muted text-[10px]">Forecast</text>
          </>
        )}
        <text x={padL} y={H - 4} className="fill-muted text-[10px]">{new Date(`${startDay}T00:00:00Z`).toLocaleDateString("en-KE", { day: "numeric", month: "short", timeZone: "UTC" })}</text>
        <text x={x(f0)} y={H - 4} textAnchor="middle" className="fill-muted text-[10px]">Today</text>
      </svg>
    </div>
  );
}

export function BranchPicker({ branches, current, path }: { branches: { id: string; name: string }[]; current: string; path: string }) {
  if (branches.length < 2) return null;
  return (
    <nav aria-label="Branch" className="flex flex-wrap gap-1">
      {branches.map((b) => (
        <Link key={b.id} href={`${path}?branch=${b.id}`} aria-current={b.id === current ? "page" : undefined}
          className={cn("rounded-full border px-3 py-1 text-sm", b.id === current ? "border-teal bg-teal text-white" : "border-line bg-white hover:bg-mist")}>
          {b.name}
        </Link>
      ))}
    </nav>
  );
}

export function UpgradeNote() {
  return (
    <p className="rounded-lg border border-amber bg-amber/10 p-3 text-sm">
      Demand forecasts, steady/erratic grades and reorder suggestions come with the <strong>Biashara</strong> plan.
    </p>
  );
}

/** Shown when the database is missing the analytics tables. */
export function NotMigrated() {
  return (
    <div className="max-w-xl rounded-xl border border-line bg-white p-6">
      <h1 className="text-xl font-semibold text-ink">Analytics needs a database update</h1>
      <p className="mt-2 text-sm text-muted">
        This database does not have the analytics tables yet. Ask whoever manages it to run{" "}
        <code className="rounded bg-mist px-1">pnpm db:migrate</code> with the database owner&apos;s connection, then reload this page.
      </p>
    </div>
  );
}
