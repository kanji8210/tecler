import { ReceiptText, ShoppingCart, Undo2 } from "lucide-react";
import { getDb, withTenant } from "@tecler/db";
import { Card } from "@/components/ui/card";
import { loadSupervisor } from "@/lib/role-dashboards";
import { can, type ShopContext } from "@/lib/session";
import { cn, kes } from "@/lib/utils";
import { Empty, Greeting, Panel, SaleList, Stat, type QuickAction } from "./shared";

/** Supervisors: the floor today, cashier by cashier, refunds to check and stock to watch. */
export async function SupervisorDashboard({ shop, denied }: { shop: ShopContext; denied: boolean }) {
  const d = await withTenant(getDb(), shop.orgId, (tx) => loadSupervisor(tx, shop.branches.map((b) => b.id)));
  const actions: QuickAction[] = [
    ...(can(shop, "pos.sell") ? [{ label: "Open till", href: "/till", icon: ShoppingCart, primary: true }] : []),
    ...(can(shop, "pos.reports") ? [{ label: "Sales", href: "/app/sales", icon: ReceiptText }] : []),
  ];
  const maxHour = Math.max(1, ...d.hourly.map((h) => h.total));
  const nowHour = Number(new Date().toLocaleString("en-KE", { hour: "numeric", hour12: false, timeZone: "Africa/Nairobi" }));
  const busiest = d.hourly.reduce((a, b) => (b.total > a.total ? b : a), d.hourly[0] ?? { hour: 0, total: 0 });

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <Greeting shop={shop} subtitle="Floor overview" actions={actions} denied={denied} />

      <section aria-label="Today" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Sales today" value={kes(d.today.total)} note={`${d.today.count} receipts`} />
        <Stat label="Cashiers selling" value={String(d.byCashier.filter((c) => c.count > 0).length)} note={d.byCashier.length ? `Top: ${d.byCashier[0]!.name}` : "No sales yet"} />
        <Stat label="Refunds today" value={String(d.today.refunds)} note={d.today.refunds ? `${kes(d.today.refundTotal)} returned` : "None"} tone={d.today.refunds ? "warn" : undefined} />
        <Stat label="KRA signing" value={String(d.today.pendingEtims + d.today.rejectedEtims)} note={d.today.rejectedEtims ? `${d.today.rejectedEtims} rejected, ${d.today.pendingEtims} waiting` : `${d.today.pendingEtims} waiting to sign`} tone={d.today.rejectedEtims ? "bad" : undefined} />
      </section>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-lg font-bold">Sales by hour, today</h2>
            {busiest.total > 0 && <p className="text-sm text-muted">Busiest so far: {busiest.hour}:00 to {busiest.hour + 1}:00</p>}
          </div>
          <div className="mt-6 flex h-40 items-end gap-1.5" role="img" aria-label={`Sales by hour: ${d.hourly.filter((h) => h.total).map((h) => `${h.hour}:00 ${kes(h.total)}`).join(", ") || "none yet"}`}>
            {d.hourly.map((h) => (
              <div key={h.hour} className="flex h-full flex-1 flex-col items-center justify-end gap-1" title={`${h.hour}:00 to ${h.hour + 1}:00: ${kes(h.total)}`}>
                <div className={cn("w-full rounded-t", h.hour === nowHour ? "bg-teal" : "bg-teal/40")} style={{ height: `${h.total ? Math.max(3, (h.total / maxHour) * 100) : 1}%` }} />
                <span className={cn("text-[10px]", h.hour === nowHour ? "font-semibold" : "text-muted")}>{h.hour}</span>
              </div>
            ))}
          </div>
        </Card>
        <Panel title="Cashiers today">
          {d.byCashier.length === 0 ? <Empty>No sales yet today.</Empty> : (
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted"><tr><th className="px-5 pb-2 font-medium">Name</th><th className="pb-2 text-right font-medium">Receipts</th><th className="px-5 pb-2 text-right font-medium">Sales</th></tr></thead>
              <tbody>
                {d.byCashier.map((c) => (
                  <tr key={c.name} className="border-t border-line">
                    <td className="px-5 py-2.5">
                      <span className="font-medium">{c.name}</span>
                      {c.refunds > 0 && <span className="ml-2 whitespace-nowrap rounded-full bg-amber/20 px-1.5 text-xs">{c.refunds} refund{c.refunds === 1 ? "" : "s"}</span>}
                      {c.last && <span className="block text-xs text-muted">Last sale {c.last.toLocaleTimeString("en-KE", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" })}</span>}
                    </td>
                    <td className="py-2.5 text-right tabular-nums">{c.count}</td>
                    <td className="px-5 py-2.5 text-right font-semibold tabular-nums">{kes(c.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Refunds, last 7 days" link={can(shop, "pos.reports") ? { href: "/app/sales", label: "All sales" } : undefined}>
          {d.refunds.length === 0 ? <Empty><Undo2 size={14} className="mr-1 inline" aria-hidden="true" />No refunds this week.</Empty> : <SaleList sales={d.refunds} showCashier empty="" />}
        </Panel>
        <Panel title="Running low" link={{ href: "/app/stock", label: "Stock" }}>
          {d.lowStock.length === 0 ? <Empty>Nothing below its reorder level.</Empty> : (
            <ul>
              {d.lowStock.map((p) => (
                <li key={p.name} className="flex items-center justify-between border-t border-line px-5 py-3 text-sm">
                  <span className="font-medium">{p.name}</span>
                  <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", p.onHand <= 0 ? "bg-red-100 text-red-800" : "bg-amber/20 text-teal-deep")}>{p.onHand} left · reorder at {p.reorderLevel}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
