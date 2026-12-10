import Link from "next/link";
import { nairobiToday } from "@tecler/module-analytics";
import { BranchPicker, Grade, NotMigrated, UpgradeNote } from "@/components/analytics";
import { Card } from "@/components/ui/card";
import { fmt, lasts, loadAnalytics, NOT_MIGRATED, shortDay } from "@/lib/analytics";
import { requirePermission } from "@/lib/session";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** Odoo-style replenishment list: what to order, how much, by when. */
export default async function Reorder({ searchParams }: { searchParams: Promise<{ branch?: string }> }) {
  const shop = await requirePermission("analytics.view");
  const { branch } = await searchParams;
  const view = await loadAnalytics(shop, branch);
  if (view === NOT_MIGRATED) return <NotMigrated />;
  if (!view) return <p className="text-muted">You are not assigned to a branch yet.</p>;
  const today = nairobiToday();

  const rows = view.rows
    .filter((r) => r.suggestion)
    .sort((a, b) => a.suggestion!.orderBy.localeCompare(b.suggestion!.orderBy) || a.abc.localeCompare(b.abc) || (a.daysOfCover ?? 0) - (b.daysOfCover ?? 0));
  const bySupplier = new Map<string, number>();
  for (const r of rows) bySupplier.set(r.suggestion!.supplier ?? "No supplier set", (bySupplier.get(r.suggestion!.supplier ?? "No supplier set") ?? 0) + 1);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted">{view.branchName}</p>
          <h1 className="font-display text-3xl font-bold">Reorder</h1>
          {view.advanced && <p className="mt-1 text-sm text-muted">{rows.length === 0 ? "Nothing to order in the next few days." : `${rows.length} product${rows.length === 1 ? "" : "s"} to order, ${[...bySupplier.entries()].map(([s, n]) => (s === "No supplier set" ? `${n} with no supplier set` : `${n} from ${s}`)).join(", ")}.`}</p>}
        </div>
        <BranchPicker branches={shop.branches} current={view.branchId} path="/app/analytics/reorder" />
      </header>

      {!view.advanced ? (
        <UpgradeNote />
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="border-b border-line text-muted">
              <tr>
                <th className="p-3">Product</th><th className="p-3">Grade</th><th className="p-3 text-right">In stock</th><th className="p-3 text-right">Lasts</th>
                <th className="p-3 text-right">Reorder point</th><th className="p-3 text-right">Order</th><th className="p-3">Order by</th><th className="p-3">Supplier</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={8} className="p-6 text-center text-muted">Nothing needs ordering. Set min/max rules on a product page to control this list.</td></tr>}
              {rows.map((r) => {
                const s = r.suggestion!;
                const now = s.orderBy <= today;
                return (
                  <tr key={r.productId} className="border-b border-line last:border-0">
                    <td className="p-3"><Link href={`/app/analytics/${r.productId}?branch=${view.branchId}`} className="font-medium hover:underline">{r.name}</Link></td>
                    <td className="p-3"><Grade abc={r.abc} xyz={r.xyz} /></td>
                    <td className="p-3 text-right tabular-nums">{fmt(r.onHand, 1)} {r.unit}</td>
                    <td className="p-3 text-right">{lasts(r.onHand, r.daysOfCover)}</td>
                    <td className="p-3 text-right tabular-nums">{fmt(s.reorderPoint, 1)}</td>
                    <td className="p-3 text-right font-semibold tabular-nums">{fmt(s.quantity)} {r.unit}</td>
                    <td className="p-3"><span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", now ? "bg-red-100 text-red-800" : "bg-amber/20 text-teal-deep")}>{now ? "Today" : shortDay(s.orderBy)}</span></td>
                    <td className="p-3 text-muted">{s.supplier ?? "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
      {view.advanced && <p className="text-xs text-muted">Quantities order up to the product&apos;s max, or a week past the reorder point when no max is set. Reorder point = forecast demand over the delivery time plus safety stock for a 95% chance of not running out. Purchase orders arrive with the Procurement module.</p>}
    </div>
  );
}
