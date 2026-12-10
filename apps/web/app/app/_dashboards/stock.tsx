import Link from "next/link";
import { Boxes, Package, ShoppingBasket } from "lucide-react";
import { getDb, withTenant } from "@tecler/db";
import { reorderList } from "@tecler/module-analytics/server";
import { loadPerformance, qty } from "@/lib/analytics";
import { loadStock } from "@/lib/role-dashboards";
import { can, type ShopContext } from "@/lib/session";
import { cn } from "@/lib/utils";
import { Empty, Greeting, Panel, Stat, type QuickAction } from "./shared";

const KIND_LABEL: Record<string, string> = {
  opening: "Opening stock", receipt: "Received", return: "Customer return", transfer_in: "Transfer in", transfer_out: "Transfer out",
  adjustment: "Adjustment", stock_take: "Stock take", disposal: "Disposed", sale: "Sold",
};

/** Stock clerks: what to order, product data to fix, and recent stock movements. */
export async function StockDashboard({ shop, denied }: { shop: ShopContext; denied: boolean }) {
  const branch = shop.branches.find((b) => b.id === shop.branchId);
  const d = await withTenant(getDb(), shop.orgId, (tx) => loadStock(tx, shop.branchId));
  const insights = can(shop, "analytics.view") && branch ? (await loadPerformance(shop, branch.id, 30)).report : null;
  const reorder = insights ? reorderList(insights, 3).slice(0, 8) : [];
  const dead = insights ? insights.rows.filter((p) => p.dead).slice(0, 5) : [];
  const actions: QuickAction[] = [
    { label: "Stock", href: "/app/stock", icon: Boxes, primary: true },
    { label: "Products", href: "/app/products", icon: Package },
    ...(insights ? [{ label: "Reorder list", href: "/app/analytics/reorder", icon: ShoppingBasket }] : []),
  ];
  const gaps = d.counts.noBarcode + d.counts.noKraCode;

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <Greeting shop={shop} subtitle="Stock room" actions={actions} denied={denied} />

      <section aria-label="Stock today" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="To reorder now" value={insights ? String(insights.totals.reorderNow) : "—"} note="At or below their minimum" href={insights ? "/app/analytics/reorder" : undefined} tone={insights?.totals.reorderNow ? "warn" : undefined} />
        <Stat label="Deliveries received today" value={String(d.receivedToday)} />
        <Stat label="Products missing codes" value={String(gaps)} note={`${d.counts.noBarcode} without barcode, ${d.counts.noKraCode} without KRA item code`} tone={d.counts.noKraCode ? "warn" : undefined} />
        <Stat label="Negative stock" value={String(d.counts.negative)} note={d.counts.negative ? "Sold more than the ledger holds: count these" : "Ledger looks right"} tone={d.counts.negative ? "bad" : undefined} />
      </section>

      <div className="grid gap-6 xl:grid-cols-3">
        <Panel title="Order soon" link={insights ? { href: "/app/analytics/reorder", label: "Full list" } : undefined} className="xl:col-span-2">
          {!insights ? <Empty>Ask the owner for access to Insights to see reorder suggestions.</Empty> : reorder.length === 0 ? <Empty>Nothing needs ordering in the next 3 days.</Empty> : (
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted">
                <tr><th className="px-5 pb-2 font-medium">Product</th><th className="pb-2 text-right font-medium">In stock</th><th className="pb-2 text-right font-medium">Sells a day</th><th className="px-5 pb-2 text-right font-medium">Order</th></tr>
              </thead>
              <tbody>
                {reorder.map((p) => (
                  <tr key={p.productId} className="border-t border-line">
                    <td className="px-5 py-2.5 font-medium"><Link href={`/app/analytics/${p.productId}`} className="hover:text-teal hover:underline">{p.name}</Link></td>
                    <td className="py-2.5 text-right tabular-nums">{qty(p.onHand, 2)}</td>
                    <td className="py-2.5 text-right tabular-nums">{qty(p.dailyRate)}</td>
                    <td className="px-5 py-2.5 text-right font-semibold tabular-nums">
                      {p.reorder.due ? `${qty(p.reorder.quantity, 0)} ${p.unit} now` : <span className="font-normal text-muted">in {p.reorder.orderInDays} days</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
        <Panel title="Fix product details" link={{ href: "/app/products", label: "Products" }}>
          {d.missing.length === 0 ? <Empty>Every product has a barcode, KRA item code and cost.</Empty> : (
            <ul>
              {d.missing.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-3 text-sm">
                  <span className="flex-1 font-medium">{p.name}</span>
                  {!p.barcode && <Tag>barcode</Tag>}
                  {!p.itemCode && <Tag>KRA code</Tag>}
                  {!p.cost && <Tag>cost</Tag>}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Recent stock movements">
          {d.movements.length === 0 ? <Empty>No deliveries, transfers or adjustments yet. Sales are left out.</Empty> : (
            <ul>
              {d.movements.map((m, i) => (
                <li key={i} className="flex items-center justify-between gap-3 border-t border-line px-5 py-3 text-sm">
                  <span className="min-w-0">
                    <span className="font-medium">{m.name}</span>
                    <span className="block text-xs text-muted">
                      {KIND_LABEL[m.kind] ?? m.kind} · {m.at.toLocaleString("en-KE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" })}{m.by ? ` · ${m.by}` : ""}
                    </span>
                  </span>
                  <span className={cn("font-semibold tabular-nums", m.quantity < 0 ? "text-red-700" : "text-teal")}>{m.quantity > 0 ? "+" : ""}{qty(m.quantity, 2)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title={d.negative.length ? "Count these" : "Dead stock"} link={insights && !d.negative.length ? { href: "/app/analytics?view=dead", label: "All" } : undefined}>
          {d.negative.length > 0 ? (
            <ul>
              {d.negative.map((p) => (
                <li key={p.name} className="flex items-center justify-between border-t border-line px-5 py-3 text-sm">
                  <span className="font-medium">{p.name}</span>
                  <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">{qty(p.onHand, 2)} on record</span>
                </li>
              ))}
            </ul>
          ) : dead.length === 0 ? <Empty>No products sitting unsold for 60 days.</Empty> : (
            <ul>
              {dead.map((p) => (
                <li key={p.productId} className="flex items-center justify-between border-t border-line px-5 py-3 text-sm">
                  <span className="font-medium">{p.name}</span>
                  <span className="text-muted">{qty(p.onHand, 2)} {p.unit} · {p.daysSinceSale == null ? "never sold" : `last sold ${p.daysSinceSale} days ago`}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}

function Tag({ children }: { children: React.ReactNode }) {
  return <span className="rounded-full bg-amber/20 px-2 py-0.5 text-xs font-medium text-teal-deep">no {children}</span>;
}
