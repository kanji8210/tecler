import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, CheckCircle2, Circle, Package, Plug, ShoppingCart, UserPlus } from "lucide-react";
import { getDb, withTenant } from "@tecler/db";
import { listIntegrations } from "@tecler/module-settings/integrations";
import type { Role } from "@tecler/platform";
import { ROLE_PRESETS } from "@tecler/platform";
import { AccountantDashboard, CashierDashboard, StockDashboard, SupervisorDashboard } from "@/components/role-dashboards";
import { Card } from "@/components/ui/card";
import { loadDashboard } from "@/lib/dashboard";
import { loadAccountant, loadCashier, loadStock, loadSupervisor } from "@/lib/role-dashboards";
import { can, requireShop, type ShopContext } from "@/lib/session";
import { cn, kes } from "@/lib/utils";

export const dynamic = "force-dynamic";

const METHOD_LABEL: Record<string, string> = { cash: "Cash", mpesa: "M-Pesa", card: "Card", credit: "Credit" };
const METHOD_COLOR: Record<string, string> = { mpesa: "bg-teal", cash: "bg-amber", card: "bg-teal-deep", credit: "bg-muted" };

/** Roles with a dashboard of their own. Owners and managers see the full one below. */
const STAFF_VIEWS = ["supervisor", "cashier", "stock_clerk", "accountant"] as const;
type StaffView = (typeof STAFF_VIEWS)[number];
const isStaffView = (r: string | undefined): r is StaffView => STAFF_VIEWS.includes(r as StaffView);

const STAFF_INTRO: Record<StaffView, string> = {
  cashier: "Your sales and takings today.",
  supervisor: "How the floor is doing today.",
  stock_clerk: "What needs restocking and what changed.",
  accountant: "This month's sales, VAT and KRA eTIMS.",
};

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ denied?: string; as?: string }> }) {
  const shop = await requireShop();
  const { denied, as } = await searchParams;
  // Owners can preview what each kind of staff sees with ?as=cashier etc.
  const preview = shop.role === "owner" && isStaffView(as) ? as : null;
  const view: StaffView | null = preview ?? (isStaffView(shop.role) ? shop.role : null);
  if (view) return <StaffDashboard shop={shop} view={view} preview={Boolean(preview)} denied={Boolean(denied)} />;

  const showMoney = can(shop, "dashboard.money");
  const { data, integrations } = await withTenant(getDb(), shop.orgId, async (tx) => ({
    data: await loadDashboard(tx, shop.branches.map((b) => b.id)),
    integrations: await listIntegrations(tx),
  }));
  const on = (id: string) => integrations.find((i) => i.provider === id)?.enabled ?? false;

  const change = data.yesterday.total ? ((data.today.total - data.yesterday.total) / data.yesterday.total) * 100 : null;
  const maxDay = Math.max(1, ...data.week.map((w) => w.total));
  const mixTotal = data.paymentMix.reduce((a, m) => a + m.amount, 0);
  const hour = Number(new Date().toLocaleString("en-KE", { hour: "numeric", hour12: false, timeZone: "Africa/Nairobi" }));
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  const setup = [
    { done: data.counts.products > 0, label: "Add your products", href: "/app/products" },
    { done: on("mpesa_daraja"), label: "Connect M-Pesa", href: "/app/settings/integrations/mpesa_daraja", admin: true },
    { done: on("kra_etims"), label: "Connect KRA eTIMS", href: "/app/settings/integrations/kra_etims", admin: true },
    { done: data.counts.staff > 1, label: "Add your staff", href: "/app/settings/users/new", admin: true },
    { done: data.today.count > 0 || data.recent.length > 0, label: "Make your first sale", href: "/till" },
  ].filter((s) => !s.admin || can(shop, "settings.users"));
  const setupLeft = setup.filter((s) => !s.done).length;

  const actions = [
    { label: "Open till", href: "/till", icon: ShoppingCart, show: can(shop, "pos.sell"), primary: true },
    { label: "Add product", href: "/app/products", icon: Package, show: can(shop, "inventory.edit") },
    { label: "Add user", href: "/app/settings/users/new", icon: UserPlus, show: can(shop, "settings.users") },
    { label: "Payments & KRA", href: "/app/settings/integrations", icon: Plug, show: can(shop, "settings.integrations") },
  ].filter((a) => a.show);

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      {shop.role === "owner" && <PreviewBar current={null} />}
      {denied && <p role="alert" className="rounded-lg border border-amber bg-amber/10 p-3 text-sm">You don&apos;t have access to that page. Ask the owner if you need it.</p>}

      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted">{new Date().toLocaleDateString("en-KE", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Nairobi" })} · {shop.branches.length === 1 ? shop.branches[0]!.name : `${shop.branches.length} branches`}</p>
          <h1 className="font-display text-3xl font-bold">{greeting}, {shop.userName.split(" ")[0]}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {actions.map((a) => (
            <Link key={a.href} href={a.href} className={cn("inline-flex min-h-11 items-center gap-2 rounded-lg px-4 text-sm font-semibold", a.primary ? "bg-teal text-white hover:bg-teal-deep" : "border border-line bg-white hover:bg-mist")}>
              <a.icon size={16} aria-hidden="true" /> {a.label}
            </Link>
          ))}
        </div>
      </header>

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
            <PaymentMix mix={data.paymentMix} total={mixTotal} />
          </Card>
        ) : null}
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        {showMoney && setupLeft > 0 && (
          <Card>
            <h2 className="font-display text-lg font-bold">How customers paid</h2>
            <p className="text-sm text-muted">Last 7 days</p>
            <PaymentMix mix={data.paymentMix} total={mixTotal} />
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
    </div>
  );
}

function PaymentMix({ mix, total }: { mix: { method: string; amount: number }[]; total: number }) {
  if (total === 0) return <p className="mt-4 text-sm text-muted">No payments yet.</p>;
  return (
    <div className="mt-4 flex flex-col gap-4">
      <div className="flex h-3 overflow-hidden rounded-full bg-mist" aria-hidden="true">
        {mix.map((m) => <div key={m.method} className={METHOD_COLOR[m.method] ?? "bg-muted"} style={{ width: `${(m.amount / total) * 100}%` }} />)}
      </div>
      <ul className="flex flex-col gap-2 text-sm">
        {mix.map((m) => (
          <li key={m.method} className="flex items-center justify-between">
            <span className="flex items-center gap-2"><span aria-hidden="true" className={cn("size-2.5 rounded-full", METHOD_COLOR[m.method] ?? "bg-muted")} />{METHOD_LABEL[m.method] ?? m.method}</span>
            <span><span className="font-semibold">{kes(m.amount)}</span> <span className="text-muted">{Math.round((m.amount / total) * 100)}%</span></span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function greet(name: string) {
  const hour = Number(new Date().toLocaleString("en-KE", { hour: "numeric", hour12: false, timeZone: "Africa/Nairobi" }));
  return `${hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening"}, ${name.split(" ")[0]}`;
}

async function StaffDashboard({ shop, view, preview, denied }: { shop: ShopContext; view: StaffView; preview: boolean; denied: boolean }) {
  const ids = shop.branches.map((b) => b.id);
  const body = await withTenant(getDb(), shop.orgId, async (tx) => {
    switch (view) {
      case "cashier": return <CashierDashboard data={await loadCashier(tx, shop.userId, ids)} />;
      case "supervisor": return <SupervisorDashboard data={await loadSupervisor(tx, ids)} />;
      case "stock_clerk": return <StockDashboard data={await loadStock(tx, ids)} canReorder={can(shop, "analytics.view")} />;
      case "accountant": return <AccountantDashboard data={await loadAccountant(tx, ids)} />;
    }
  });
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      {preview && <PreviewBar current={view} />}
      {denied && <p role="alert" className="rounded-lg border border-amber bg-amber/10 p-3 text-sm">You don&apos;t have access to that page. Ask the owner if you need it.</p>}
      <header>
        <p className="text-sm text-muted">
          {new Date().toLocaleDateString("en-KE", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Nairobi" })} · {shop.branches.length === 1 ? shop.branches[0]!.name : `${shop.branches.length} branches`} · {ROLE_PRESETS[view as Role].label}
        </p>
        <h1 className="font-display text-3xl font-bold">{greet(shop.userName)}</h1>
        <p className="mt-1 text-muted">{STAFF_INTRO[view]}</p>
      </header>
      {body}
    </div>
  );
}

/** Owner-only strip to switch between the dashboards each role sees. */
function PreviewBar({ current }: { current: StaffView | null }) {
  const items: { label: string; href: string; on: boolean }[] = [
    { label: "Owner & manager", href: "/app", on: current === null },
    ...STAFF_VIEWS.map((r) => ({ label: ROLE_PRESETS[r].label, href: `/app?as=${r}`, on: current === r })),
  ];
  return (
    <nav aria-label="Preview staff dashboards" className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-muted">See the dashboard as:</span>
      {items.map((i) => (
        <Link key={i.href} href={i.href} aria-current={i.on ? "page" : undefined}
          className={cn("rounded-full border px-3 py-1", i.on ? "border-teal bg-teal text-white" : "border-line bg-white hover:bg-mist")}>
          {i.label}
        </Link>
      ))}
      {current && <span className="text-muted">Preview with your own data. Cashier figures show your own sales.</span>}
    </nav>
  );
}
