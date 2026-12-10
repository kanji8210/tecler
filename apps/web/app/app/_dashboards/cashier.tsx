import { AlertTriangle, ReceiptText, ShoppingCart } from "lucide-react";
import { getDb, withTenant } from "@tecler/db";
import { Card } from "@/components/ui/card";
import { loadCashier } from "@/lib/role-dashboards";
import { can, type ShopContext } from "@/lib/session";
import { kes } from "@/lib/utils";
import { Empty, Greeting, Panel, PaymentMix, SaleList, Stat, type QuickAction } from "./shared";

/** Cashiers: their own sales today, how customers paid, and items to tell the supervisor about. */
export async function CashierDashboard({ shop, denied }: { shop: ShopContext; denied: boolean }) {
  const d = await withTenant(getDb(), shop.orgId, (tx) => loadCashier(tx, shop.userId, shop.branches.map((b) => b.id)));
  const actions: QuickAction[] = [
    ...(can(shop, "pos.sell") ? [{ label: "Open till", href: "/till", icon: ShoppingCart, primary: true }] : []),
    ...(can(shop, "pos.reports") ? [{ label: "Sales", href: "/app/sales", icon: ReceiptText }] : []),
  ];
  const change = d.yesterday.total ? ((d.today.total - d.yesterday.total) / d.yesterday.total) * 100 : null;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <Greeting shop={shop} subtitle="Your sales" actions={actions} denied={denied} />

      {can(shop, "pos.sell") && (
        <a href="/till" className="flex items-center justify-between gap-4 rounded-2xl bg-teal p-6 text-white hover:bg-teal-deep">
          <span>
            <span className="block font-display text-2xl font-bold">Start selling</span>
            <span className="text-sm text-white/80">The till works offline. Sales sync when the internet is back.</span>
          </span>
          <ShoppingCart size={36} aria-hidden="true" />
        </a>
      )}

      <section aria-label="Your day" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="You sold today, after refunds" value={kes(d.today.total)} note={change == null ? `${kes(d.yesterday.total)} yesterday` : `${change >= 0 ? "Up" : "Down"} ${Math.abs(change).toFixed(0)}% on yesterday`} />
        <Stat label="Receipts" value={String(d.today.count)} note={`${d.yesterday.count} yesterday`} />
        <Stat label="Items scanned" value={String(Math.round(d.today.items))} />
        <Stat label="Average receipt" value={kes(d.today.avg)} />
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <Panel title="Your recent sales" className="lg:col-span-2">
          <SaleList sales={d.recent} empty="No sales yet today. Open the till to start." />
        </Panel>
        <div className="flex flex-col gap-6">
          <Card>
            <h2 className="font-display text-lg font-bold">Payments you took</h2>
            <p className="text-sm text-muted">Today. Count your drawer against the cash line.</p>
            <PaymentMix mix={d.byMethod} />
          </Card>
          <Panel title="Out of stock">
            {d.outOfStock.length === 0 ? <Empty>Everything that sells here is in stock.</Empty> : (
              <ul>
                {d.outOfStock.map((p) => (
                  <li key={p.name} className="flex items-center gap-2 border-t border-line px-5 py-3 text-sm">
                    <AlertTriangle size={14} className="text-red-700" aria-hidden="true" />
                    <span className="flex-1 font-medium">{p.name}</span>
                    <span className="text-xs text-muted">tell your supervisor</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
