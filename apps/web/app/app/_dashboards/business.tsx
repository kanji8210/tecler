import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, CheckCircle2, ChartColumn, Circle, Package, Plug, ShoppingCart, UserPlus } from "lucide-react";
import { getDb, withTenant } from "@tecler/db";
import { listIntegrations } from "@tecler/module-settings/integrations";
import { Card } from "@/components/ui/card";
import { loadPerformance, qty } from "@/lib/analytics";
import { loadDashboard } from "@/lib/dashboard";
import { can, type ShopContext } from "@/lib/session";
import { cn, kes } from "@/lib/utils";
import { Greeting, METHOD_LABEL, PaymentMix, type QuickAction } from "./shared";

/** Owners and managers: the whole business today, setup, and what to act on. */
export async function BusinessDashboard({ shop, denied }: { shop: ShopContext; denied: boolean }) {
  const showMoney = can(shop, "dashboard.money");
  const showInsights = can(shop, "analytics.view") && !!shop.branchId;
  const { data, integrations } = await withTenant(getDb(), shop.orgId, async (tx) => ({
    data: await loadDashboard(tx, shop.branches.map((b) => b.id)),
    integrations: await listIntegrations(tx),
  }));
  const insights = showInsights ? (await loadPerformance(shop, shop.branchId, 30)).report : null;
  const on = (id: string) => integrations.find((i) => i.provider === id)?.enabled ?? false;

  const change = data.yesterday.total ? ((data.today.total - data.yesterday.total) / data.yesterday.total) * 100 : null;
  const maxDay = Math.max(1, ...data.week.map((w) => w.total));

  const setup = [
    { done: data.counts.products > 0, label: "Add your products", href: "/app/products" },
    { done: data.counts.devices > 0, label: "Set up a till that works offline", href: "/till/setup" },
    { done: on("mpesa_daraja"), label: "Connect M-Pesa", href: "/app/settings/integrations/mpesa_daraja", admin: true },
    { done: on("kra_etims"), label: "Connect KRA eTIMS", href: "/app/settings/integrations/kra_etims", admin: true },
    { done: data.counts.staff > 1, label: "Add your staff", href: "/app/settings/users/new", admin: true },
    { done: data.today.count > 0 || data.recent.length > 0, label: "Make your first sale", href: "/till" },
  ].filter((s) => !s.admin || can(shop, "settings.users"));
  const setupLeft = setup.filter((s) => !s.done).length;

  const actions: QuickAction[] = [
    { label: "Open till", href: "/till", icon: ShoppingCart, show: can(shop, "pos.sell"), primary: true },
    { label: "Add product", href: "/app/products", icon: Package, show: can(shop, "inventory.edit") },
    { label: "Add user", href: "/app/settings/users/new", icon: UserPlus, show: can(shop, "settings.users") },
    { label: "Payments & KRA", href: "/app/settings/integrations", icon: Plug, show: can(shop, "settings.integrations") },
  ].filter((a) => a.show);
  const top = insights ? [...insights.rows].filter((p) => p.units7 > 0).sort((a, b) => b.salesPeriod - a.salesPeriod).slice(0, 5) : [];

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <Greeting shop={shop} actions={actions} denied={denied} />

      {showMoney && (
        <section aria-label="Today" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Card className="p-5">
            <p className="text-sm text-muted">Sales today</p>
            <p className="mt-1 font-display text-3xl font-bold">{kes(data.today.total)}</p>
            {change !== null && (
              <p className={cn("mt-1 inline-flex items-center gap-1 text-sm", change >= 0 ? "text-teal" : "text-red-700")}>
                {change >= 0 ? <ArrowUpRight size={14} aria-hidden="true" /> : <ArrowDownRight size={14} aria-hidden="true" />}
                {Math.abs(change).toFixed(0)}% vs yesterday
              </p>
            )}
          </Card>
          <Card className="p-5"><p className="text-sm text-muted">Receipts</p><p className="mt-1 font-display text-3xl font-bold">{data.today.count}</p><p className="mt-1 text-sm text-muted">{data.yesterday.count} yesterday</p></Card>
          <Card className="p-5"><p className="text-sm text-muted">Average basket</p><p className="mt-1 font-display text-3xl font-bold">{kes(data.today.avg)}</p></Card>
          <Card className="p-5"><p className="text-sm text-muted">VAT collected</p><p className="mt-1 font-display text-3xl font-bold">{kes(data.today.tax)}</p><p className="mt-1 text-sm text-muted">{data.pendingEtims} awaiting KRA signing</p></Card>
        </section>
      )}

      <div className="grid gap-6 xl:grid-cols-3">
        {showMoney && (
          <Card className="xl:col-span-2">
            <h2 className="font-display text-lg font-bold">Last 7 days</h2>
            <div className="mt-6 flex h-48 items-end gap-3" role="img" aria-label={`Daily sales: ${data.week.map((w) => `${w.day} ${kes(w.total)}`).join(", ")}`}>
              {data.week.map((w, i) => {
                const isToday = i === data.week.length - 1;
                return (
                  <div key={w.day} className="flex h-full flex-1 flex-col items-center justify-end gap-2">
                    <span className="text-[11px] text-muted">{w.total ? Math.round(w.total).toLocaleString("en-KE") : ""}</span>
                    <div title={kes(w.total)} className={cn("w-full max-w-12 rounded-t-md", isToday ? "bg-teal" : "bg-teal/35")} style={{ height: `${Math.max(2, (w.total / maxDay) * 100)}%` }} />
                    <span className={cn("text-xs", isToday ? "font-semibold" : "text-muted")}>{new Date(w.day).toLocaleDateString("en-KE", { weekday: "short" })}</span>
                  </div>
                );
              })}
            </div>
          </Card>
        )}

        {setupLeft > 0 ? (
          <Card>
            <h2 className="font-display text-lg font-bold">Get set up</h2>
            <p className="text-sm text-muted">{setup.length - setupLeft} of {setup.length} done</p>
            <ul className="mt-4 flex flex-col gap-1">
              {setup.map((s) => (
                <li key={s.label}>
                  <Link href={s.href} className="flex min-h-10 items-center gap-3 rounded-lg px-2 text-sm hover:bg-mist">
                    {s.done ? <CheckCircle2 size={18} className="text-teal" aria-label="Done" /> : <Circle size={18} className="text-line" aria-label="To do" />}
                    <span className={s.done ? "text-muted line-through" : "font-medium"}>{s.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        ) : showMoney ? (
          <Card>
            <h2 className="font-display text-lg font-bold">How customers paid</h2>
            <p className="text-sm text-muted">Last 7 days</p>
            <PaymentMix mix={data.paymentMix} />
          </Card>
        ) : null}
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        {showMoney && setupLeft > 0 && (
          <Card>
            <h2 className="font-display text-lg font-bold">How customers paid</h2>
            <p className="text-sm text-muted">Last 7 days</p>
            <PaymentMix mix={data.paymentMix} />
          </Card>
        )}
        {showMoney && (
          <Card className="p-0">
            <div className="flex items-center justify-between p-5 pb-3">
              <h2 className="font-display text-lg font-bold">Recent sales</h2>
              <Link href="/app/sales" className="text-sm text-teal underline">All sales</Link>
            </div>
            <ul>
              {data.recent.length === 0 && <li className="px-5 pb-5 text-sm text-muted">No sales yet.</li>}
              {data.recent.map((r) => (
                <li key={r.id} className="flex items-center justify-between border-t border-line px-5 py-3 text-sm">
                  <span>
                    <span className="font-medium">{r.soldAt.toLocaleTimeString("en-KE", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" })}</span>
                    <span className="text-muted"> · {METHOD_LABEL[r.method ?? ""] ?? "—"} · KRA {r.etimsStatus}</span>
                  </span>
                  <span className="font-semibold">{kes(r.total)}</span>
                </li>
              ))}
            </ul>
          </Card>
        )}
        <Card className="p-0">
          <div className="flex items-center justify-between p-5 pb-3">
            <h2 className="font-display text-lg font-bold">Running low</h2>
            <Link href="/app/stock" className="text-sm text-teal underline">Stock</Link>
          </div>
          <ul>
            {data.lowStock.length === 0 && <li className="px-5 pb-5 text-sm text-muted">Nothing below its reorder level. Set reorder levels on products to get alerts here.</li>}
            {data.lowStock.map((p) => (
              <li key={p.name} className="flex items-center justify-between border-t border-line px-5 py-3 text-sm">
                <span className="font-medium">{p.name}</span>
                <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", p.onHand <= 0 ? "bg-red-100 text-red-800" : "bg-amber/20 text-teal-deep")}>{p.onHand} left · reorder at {p.reorderLevel}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {insights && (
        <Card className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold">Insights, last 30 days</h2>
            <Link href="/app/analytics" className="inline-flex items-center gap-1 text-sm text-teal underline"><ChartColumn size={14} aria-hidden="true" />Product performance</Link>
          </div>
          <div className="grid gap-4 md:grid-cols-[1fr_16rem]">
            <div>
              <p className="text-sm text-muted">Best sellers</p>
              {top.length === 0 ? <p className="mt-2 text-sm text-muted">No sales in the last week.</p> : (
                <ol className="mt-2 flex flex-col gap-1.5 text-sm">
                  {top.map((p, i) => (
                    <li key={p.productId} className="flex items-center gap-3">
                      <span className="w-4 text-muted">{i + 1}</span>
                      <Link href={`/app/analytics/${p.productId}`} className="flex-1 truncate font-medium hover:text-teal hover:underline">{p.name}</Link>
                      <span className="text-muted tabular-nums">{qty(p.units28 / 28)} a day</span>
                      <span className="w-28 text-right font-semibold tabular-nums">{kes(p.salesPeriod)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
            <div className="flex flex-col gap-2 text-sm">
              <Link href="/app/analytics/reorder" className="flex items-center justify-between rounded-lg border border-line p-3 hover:border-teal">
                <span>To reorder now</span><span className="font-display text-xl font-bold">{insights.totals.reorderNow}</span>
              </Link>
              <Link href="/app/analytics?view=dead" className="flex items-center justify-between rounded-lg border border-line p-3 hover:border-teal">
                <span>Dead stock</span><span className="font-display text-xl font-bold">{insights.totals.deadCount}</span>
              </Link>
              {showMoney && insights.totals.grossProfit != null && (
                <div className="flex items-center justify-between rounded-lg border border-line p-3">
                  <span>Gross profit</span><span className="font-display text-xl font-bold">{kes(insights.totals.grossProfit)}</span>
                </div>
              )}
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
