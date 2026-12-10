import Link from "next/link";
import { Download } from "lucide-react";
import { reorderList } from "@tecler/module-analytics/server";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { kes } from "@/lib/utils";
import { analyticsAccess, loadPerformance, qty, scope } from "@/lib/analytics";
import { requirePermission } from "@/lib/session";
import { LockedNotice, ScopeBar } from "../scope-bar";

export const dynamic = "force-dynamic";

export default async function Reorder({ searchParams }: { searchParams: Promise<{ branch?: string }> }) {
  const shop = await requirePermission("analytics.view");
  const { branch } = scope(shop, await searchParams);
  const access = analyticsAccess(shop);
  if (!branch) return <Card><p className="text-sm text-muted">You are not assigned to a branch yet.</p></Card>;

  const header = (
    <div className="flex flex-col gap-1">
      <h1 className="font-display text-3xl font-bold">Reorder</h1>
      <p className="text-sm text-muted">{branch.name} · products at their minimum now, or within the next 7 days.</p>
    </div>
  );
  if (!access.reorder) return <div className="flex flex-col gap-6">{header}<LockedNotice feature="Reorder suggestions" /></div>;

  const { report } = await loadPerformance(shop, branch.id, 30);
  const list = reorderList(report, 7);
  const total = list.reduce((s, p) => s + (p.reorder.due ? p.reorder.estCost ?? 0 : 0), 0);
  const orderBy = (days: number | null) =>
    days == null ? "—" : days <= 0 ? "Today" : new Date(Date.now() + days * 86_400_000).toLocaleDateString("en-KE", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Nairobi" });

  return (
    <div className="flex flex-col gap-6">
      {header}
      <ScopeBar path="/app/analytics/reorder" branches={shop.branches} branchId={branch.id} canRefresh={access.refresh} forecastsAt={report.forecastsAt} />
      <Card className="flex flex-col gap-3 p-0">
        <div className="flex flex-wrap items-center gap-3 px-6 pt-5">
          <p className="text-sm">
            <span className="font-semibold">{list.filter((p) => p.reorder.due).length}</span> to order now
            {access.costs && total > 0 && <>, about <span className="font-semibold">{kes(total)}</span> at cost</>}
            {" · "}{list.filter((p) => !p.reorder.due).length} coming up
          </p>
          {access.exportCsv && list.length > 0 && (
            <Button asChild variant="outline" size="sm" className="ml-auto">
              <a href={`/app/analytics/reorder/csv?branch=${branch.id}`} download><Download size={14} aria-hidden="true" />Download CSV</a>
            </Button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="border-y border-line bg-mist/60 text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="p-3 pl-6">Product</th>
                <th className="p-3 text-right">In stock</th>
                <th className="p-3 text-right">Sells a day</th>
                <th className="p-3 text-right">Min</th>
                <th className="p-3 text-right">Max</th>
                <th className="p-3 text-right">Order qty</th>
                <th className="p-3">Order by</th>
                {access.costs && <th className="p-3 text-right">Est. cost</th>}
                <th className="p-3 pr-6">Supplier</th>
              </tr>
            </thead>
            <tbody>
              {list.length === 0 && <tr><td colSpan={9} className="p-8 text-center text-muted">Nothing to reorder this week.</td></tr>}
              {list.map((p) => (
                <tr key={p.productId} className="border-b border-line last:border-0">
                  <td className="p-3 pl-6 font-medium"><Link href={`/app/analytics/${p.productId}?branch=${branch.id}`} className="hover:text-teal hover:underline">{p.name}</Link></td>
                  <td className="p-3 text-right tabular-nums">{qty(p.onHand, 2)} <span className="text-muted">{p.unit}</span></td>
                  <td className="p-3 text-right tabular-nums">{qty(p.dailyRate)}</td>
                  <td className="p-3 text-right tabular-nums">{qty(p.reorder.min, 0)}</td>
                  <td className="p-3 text-right tabular-nums">{qty(p.reorder.max, 0)}</td>
                  <td className="p-3 text-right font-semibold tabular-nums">{p.reorder.due ? qty(p.reorder.quantity, 0) : <span className="font-normal text-muted">Not yet</span>}</td>
                  <td className="p-3">{orderBy(p.reorder.orderInDays)}</td>
                  {access.costs && <td className="p-3 text-right tabular-nums">{p.reorder.estCost != null && p.reorder.due ? kes(p.reorder.estCost) : "—"}</td>}
                  <td className="p-3 pr-6 text-muted">{p.reorder.supplier ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="px-6 pb-5 text-xs text-muted">Minimum covers sales during the lead time plus safety stock for a 95% chance of not running out. Set your own on each product.</p>
      </Card>
    </div>
  );
}
