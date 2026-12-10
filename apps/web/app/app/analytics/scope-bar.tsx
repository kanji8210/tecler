import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PERIODS } from "@/lib/analytics";
import { refreshForecastsAction } from "./actions";

/** Branch and period pickers, plus the refresh button, shared by the analytics screens. */
export function ScopeBar({
  path, branches, branchId, period, extra, canRefresh, forecastsAt,
}: {
  path: string;
  branches: { id: string; name: string }[];
  branchId: string;
  period?: number;
  extra?: Record<string, string>;
  canRefresh: boolean;
  forecastsAt: Date | null;
}) {
  const href = (p: Record<string, string | number>) => {
    const q = new URLSearchParams({ ...extra, branch: branchId, ...(period ? { period: String(period) } : {}), ...Object.fromEntries(Object.entries(p).map(([k, v]) => [k, String(v)])) });
    return `${path}?${q}`;
  };
  return (
    <div className="flex flex-wrap items-center gap-3">
      {branches.length > 1 && (
        <form action={path} className="flex items-center gap-2">
          {period && <input type="hidden" name="period" value={period} />}
          {Object.entries(extra ?? {}).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <label htmlFor="branch" className="sr-only">Branch</label>
          <select id="branch" name="branch" defaultValue={branchId} className="min-h-9 rounded-lg border border-line bg-white px-3 text-sm">
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <Button type="submit" variant="outline" size="sm">Show</Button>
        </form>
      )}
      {period && (
        <div role="group" aria-label="Period" className="inline-flex rounded-lg border border-line bg-white p-0.5">
          {PERIODS.map((p) => (
            <Link
              key={p}
              href={href({ period: p })}
              aria-current={p === period ? "true" : undefined}
              className={cn("rounded-md px-3 py-1.5 text-sm font-medium", p === period ? "bg-teal text-white" : "text-muted hover:bg-mist")}
            >
              {p} days
            </Link>
          ))}
        </div>
      )}
      {canRefresh && (
        <form action={refreshForecastsAction} className="ml-auto flex items-center gap-3">
          <input type="hidden" name="branchId" value={branchId} />
          <span className="text-xs text-muted">
            {forecastsAt
              ? `Forecasts updated ${forecastsAt.toLocaleString("en-KE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" })}`
              : "No forecasts yet"}
          </span>
          <Button type="submit" variant="outline" size="sm"><RefreshCw size={14} aria-hidden="true" />Refresh</Button>
        </form>
      )}
    </div>
  );
}

export function LockedNotice({ feature }: { feature: string }) {
  return (
    <div className="rounded-xl border border-amber/60 bg-amber/10 p-4 text-sm">
      <p className="font-semibold">{feature} come with the Biashara plan.</p>
      <p className="mt-1 text-muted">Your plan includes product performance. Upgrade to see demand forecasts and reorder suggestions for every product.</p>
    </div>
  );
}
