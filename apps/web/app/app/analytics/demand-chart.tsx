/**
 * Daily units sold (teal) and the forecast (amber, with its 80% range) as one bar chart.
 * Server-rendered SVG; every day has a full-height hover target with a tooltip.
 * Colours were checked with the dataviz palette validator (chroma, CVD and contrast).
 */
const ACTUAL = "#00869c";
const FORECAST = "#c7790a";

export interface DemandPoint {
  date: string; // YYYY-MM-DD
  units: number;
  kind: "actual" | "forecast";
  low?: number;
  high?: number;
}

const W = 760;
const H = 220;
const PAD = { top: 12, right: 8, bottom: 26, left: 36 };

const fmtDay = (d: string) => new Date(`${d}T12:00:00+03:00`).toLocaleDateString("en-KE", { day: "numeric", month: "short", timeZone: "Africa/Nairobi" });
const fmtQty = (n: number) => new Intl.NumberFormat("en-KE", { maximumFractionDigits: 1 }).format(n);

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= v)!;
}

export function DemandChart({ points, unit }: { points: DemandPoint[]; unit: string }) {
  const max = niceMax(Math.max(...points.map((p) => Math.max(p.units, p.high ?? 0))));
  const iw = W - PAD.left - PAD.right;
  const ih = H - PAD.top - PAD.bottom;
  const step = iw / points.length;
  const bw = Math.max(2, step - 2); // 2px gap between bars
  const y = (v: number) => PAD.top + ih - (v / max) * ih;
  const firstForecast = points.findIndex((p) => p.kind === "forecast");
  const ticks = [0, max / 2, max];
  const labelIdx = new Set([0, firstForecast > 0 ? firstForecast - 1 : -1, points.length - 1].filter((i) => i >= 0));

  const actualTotal = points.filter((p) => p.kind === "actual").reduce((s, p) => s + p.units, 0);
  const forecastTotal = points.filter((p) => p.kind === "forecast").reduce((s, p) => s + p.units, 0);
  const summary = `Daily ${unit} sold over ${points.filter((p) => p.kind === "actual").length} days, total ${fmtQty(actualTotal)}` +
    (firstForecast >= 0 ? `, and a forecast of ${fmtQty(forecastTotal)} over the next ${points.length - firstForecast} days.` : ".");

  return (
    <figure className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-4 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="inline-block size-2.5 rounded-sm" style={{ background: ACTUAL }} />Sold</span>
        {firstForecast >= 0 && (
          <>
            <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="inline-block size-2.5 rounded-sm" style={{ background: FORECAST }} />Forecast</span>
            <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="inline-block h-2.5 w-1 rounded-sm" style={{ background: FORECAST, opacity: 0.25 }} />Likely range</span>
          </>
        )}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={summary}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="#d5dedb" strokeWidth={t === 0 ? 1 : 0.5} strokeDasharray={t === 0 ? undefined : "2 3"} />
            <text x={PAD.left - 6} y={y(t) + 3} textAnchor="end" fontSize="10" fill="#3f5358">{fmtQty(t)}</text>
          </g>
        ))}
        {firstForecast > 0 && (
          <g>
            <line x1={PAD.left + firstForecast * step} x2={PAD.left + firstForecast * step} y1={PAD.top} y2={PAD.top + ih} stroke="#3f5358" strokeWidth={1} strokeDasharray="3 3" />
            <text x={PAD.left + firstForecast * step + 4} y={PAD.top + 9} fontSize="10" fill="#3f5358">Forecast</text>
          </g>
        )}
        {points.map((p, i) => {
          const x = PAD.left + i * step + (step - bw) / 2;
          const color = p.kind === "actual" ? ACTUAL : FORECAST;
          const h = Math.max(0, y(0) - y(p.units));
          const r = Math.min(2, bw / 2, h);
          const tip = p.kind === "actual"
            ? `${fmtDay(p.date)}: ${fmtQty(p.units)} ${unit} sold`
            : `${fmtDay(p.date)}: about ${fmtQty(p.units)} ${unit} (likely ${fmtQty(p.low ?? 0)}–${fmtQty(p.high ?? 0)})`;
          return (
            <g key={p.date} className="group">
              <title>{tip}</title>
              <rect x={PAD.left + i * step} y={PAD.top} width={step} height={ih} fill="transparent" className="group-hover:fill-[#13262b0d]" />
              {p.kind === "forecast" && p.high != null && (
                <rect x={x} y={y(p.high)} width={bw} height={Math.max(0, y(p.low ?? 0) - y(p.high))} fill={FORECAST} opacity={0.2} rx={1} />
              )}
              {h > 0 && (
                <path
                  d={`M${x},${y(0)} V${y(p.units) + r} q0,-${r} ${r},-${r} H${x + bw - r} q${r},0 ${r},${r} V${y(0)} Z`}
                  fill={color}
                />
              )}
            </g>
          );
        })}
        {[...labelIdx].map((i) => (
          <text key={i} x={PAD.left + i * step + step / 2} y={H - 8} fontSize="10" fill="#3f5358" textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"}>
            {i === firstForecast - 1 ? "Today" : fmtDay(points[i]!.date)}
          </text>
        ))}
      </svg>
      <figcaption className="text-xs text-muted">{summary} Hover a bar for the day&apos;s figure.</figcaption>
    </figure>
  );
}
