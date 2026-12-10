import Link from "next/link";
import type { ReactNode } from "react";
import { AlertTriangle, ClipboardList, FileText, Package, ShoppingCart, Truck } from "lucide-react";
import { TAX_TYPES, type TaxType } from "@tecler/core";
import { Card } from "@/components/ui/card";
import type { AccountantData, CashierData, MethodAmount, StockData, SupervisorData } from "@/lib/role-dashboards";
import { cn, kes } from "@/lib/utils";

/** Dashboards for cashiers, supervisors, stock clerks and accountants. Owners and managers keep the full dashboard. */

export const METHOD_LABEL: Record<string, string> = { cash: "Cash", mpesa: "M-Pesa", card: "Card", credit: "Credit" };
const METHOD_COLOR: Record<string, string> = { mpesa: "bg-teal", cash: "bg-amber", card: "bg-teal-deep", credit: "bg-muted" };
const KIND_LABEL: Record<string, string> = { opening: "Opening stock", receipt: "Delivery", adjustment: "Adjustment", transfer_in: "Transfer in", transfer_out: "Transfer out", stock_take: "Stock take", return: "Customer return", disposal: "Written off" };
const time = (d: Date) => d.toLocaleTimeString("en-KE", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" });
const dayTime = (d: Date) => d.toLocaleString("en-KE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" });
const qty = (n: number) => n.toLocaleString("en-KE", { maximumFractionDigits: 1 });

// ---- shared pieces ------------------------------------------------------

export function Stat({ label, value, note, tone }: { label: string; value: ReactNode; note?: ReactNode; tone?: "alert" }) {
  return (
    <Card className="p-5">
      <p className="text-sm text-muted">{label}</p>
      <p className={cn("mt-1 font-display text-3xl font-bold", tone === "alert" && "text-red-700")}>{value}</p>
      {note && <p className="mt-1 text-sm text-muted">{note}</p>}
    </Card>
  );
}

function Panel({ title, link, children, className }: { title: string; link?: { href: string; label: string }; children: ReactNode; className?: string }) {
  return (
    <Card className={cn("p-0", className)}>
      <div className="flex items-center justify-between p-5 pb-3">
        <h2 className="font-display text-lg font-bold">{title}</h2>
        {link && <Link href={link.href} className="text-sm text-teal underline">{link.label}</Link>}
      </div>
      {children}
    </Card>
  );
}

const Empty = ({ children }: { children: ReactNode }) => <p className="px-5 pb-5 text-sm text-muted">{children}</p>;

export function PaymentMix({ mix }: { mix: MethodAmount[] }) {
  const total = mix.reduce((a, m) => a + Math.max(0, m.amount), 0);
  if (total === 0) return <p className="mt-4 text-sm text-muted">No payments yet.</p>;
  return (
    <div className="mt-4 flex flex-col gap-4">
      <div className="flex h-3 overflow-hidden rounded-full bg-mist" aria-hidden="true">
        {mix.map((m) => <div key={m.method} className={METHOD_COLOR[m.method] ?? "bg-muted"} style={{ width: `${(Math.max(0, m.amount) / total) * 100}%` }} />)}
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

function ActionLink({ href, icon: Icon, children, primary }: { href: string; icon: typeof Package; children: ReactNode; primary?: boolean }) {
  return (
    <Link href={href} className={cn("inline-flex min-h-11 items-center gap-2 rounded-lg px-4 text-sm font-semibold", primary ? "bg-teal text-white hover:bg-teal-deep" : "border border-line bg-white hover:bg-mist")}>
      <Icon size={16} aria-hidden="true" /> {children}
    </Link>
  );
}

// ---- cashier -------------------------------------------------------------

export function CashierDashboard({ data }: { data: CashierData }) {
  return (
    <>
      <div className="flex flex-wrap gap-2"><ActionLink href="/till" icon={ShoppingCart} primary>Open till</ActionLink></div>
      <section aria-label="My sales today" className="grid gap-4 sm:grid-cols-3">
        <Stat label="My sales today" value={kes(data.sales.total)} note={`${data.sales.count} receipt${data.sales.count === 1 ? "" : "s"}`} />
        <Stat label="Average basket" value={kes(data.sales.count ? data.sales.total / data.sales.count : 0)} note={data.lastSaleAt ? `Last sale at ${time(data.lastSaleAt)}` : "No sales yet today"} />
        <Stat label="Refunds (credit notes)" value={kes(data.credits.total)} note={`${data.credits.count} today`} />
      </section>
      <div className="grid gap-6 xl:grid-cols-3">
        <Card>
          <h2 className="font-display text-lg font-bold">What I should have</h2>
          <p className="text-sm text-muted">Today, by payment method. Count your cash drawer against Cash.</p>
          <PaymentMix mix={data.mix} />
        </Card>
        <Panel title="My recent sales" className="xl:col-span-2">
          {data.recent.length === 0 ? <Empty>No sales yet today. Open the till to start.</Empty> : (
            <ul>
              {data.recent.map((r) => (
                <li key={r.id} className="flex items-center justify-between border-t border-line px-5 py-3 text-sm">
                  <span>
                    <span className="font-medium">{time(r.soldAt)}</span>
                    <span className="text-muted"> · {r.status === "credit_note" ? "Refund" : METHOD_LABEL[r.method ?? ""] ?? "—"}</span>
                  </span>
                  <span className={cn("font-semibold", r.status === "credit_note" && "text-red-700")}>{r.status === "credit_note" ? "−" : ""}{kes(r.total)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}

// ---- supervisor ----------------------------------------------------------

export function SupervisorDashboard({ data }: { data: SupervisorData }) {
  const maxHour = Math.max(1, ...data.byHour.map((h) => h.total));
  const nowHour = Number(new Date().toLocaleString("en-KE", { hour: "numeric", hour12: false, timeZone: "Africa/Nairobi" }));
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <ActionLink href="/till" icon={ShoppingCart} primary>Open till</ActionLink>
        <ActionLink href="/app/sales" icon={FileText}>Sales</ActionLink>
      </div>
      <section aria-label="Today on the floor" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Sales today" value={kes(data.today.total)} note={`${data.today.count} receipts`} />
        <Stat label="Average basket" value={kes(data.today.avg)} />
        <Stat label="Refunds today" value={data.credits.length} note="Credit notes issued" />
        <Stat label="KRA eTIMS" value={data.etims.pending + data.etims.rejected} tone={data.etims.rejected ? "alert" : undefined}
          note={data.etims.rejected ? `${data.etims.rejected} rejected, ${data.etims.pending} waiting` : `${data.etims.pending} waiting to be signed`} />
      </section>
      <div className="grid gap-6 xl:grid-cols-3">
        <Panel title="Tills today" className="xl:col-span-2">
          {data.byCashier.length === 0 ? <Empty>No sales yet today.</Empty> : (
            <table className="w-full text-sm">
              <thead className="text-left text-muted"><tr className="border-t border-line"><th className="px-5 py-2 font-medium">Cashier</th><th className="py-2 text-right font-medium">Receipts</th><th className="py-2 text-right font-medium">Refunds</th><th className="py-2 text-right font-medium">Last sale</th><th className="px-5 py-2 text-right font-medium">Sales</th></tr></thead>
              <tbody>
                {data.byCashier.map((c) => (
                  <tr key={c.name} className="border-t border-line">
                    <td className="px-5 py-3 font-medium">{c.name}</td>
                    <td className="py-3 text-right tabular-nums">{c.count}</td>
                    <td className={cn("py-3 text-right tabular-nums", c.credits > 0 && "font-semibold text-red-700")}>{c.credits}</td>
                    <td className="py-3 text-right text-muted">{c.lastAt ? time(c.lastAt) : "—"}</td>
                    <td className="px-5 py-3 text-right font-semibold tabular-nums">{kes(c.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
        <Panel title="Refunds today" link={{ href: "/app/sales", label: "Sales" }}>
          {data.credits.length === 0 ? <Empty>No refunds today.</Empty> : (
            <ul>
              {data.credits.map((c) => (
                <li key={c.id} className="flex items-center justify-between border-t border-line px-5 py-3 text-sm">
                  <span><span className="font-medium">{time(c.soldAt)}</span><span className="text-muted"> · {c.cashier}</span></span>
                  <span className="font-semibold text-red-700">−{kes(c.total)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <Card>
        <h2 className="font-display text-lg font-bold">Busy hours today</h2>
        <p className="text-sm text-muted">Plan breaks and extra tills around the peaks.</p>
        <div className="mt-6 flex h-40 items-end gap-1.5" role="img" aria-label={`Sales by hour: ${data.byHour.filter((h) => h.total).map((h) => `${h.hour}:00 ${kes(h.total)}`).join(", ") || "none yet"}`}>
          {data.byHour.map((h) => (
            <div key={h.hour} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
              <div title={kes(h.total)} className={cn("w-full rounded-t", h.hour === nowHour ? "bg-teal" : "bg-teal/35")} style={{ height: `${Math.max(1, (h.total / maxHour) * 100)}%` }} />
              <span className={cn("text-[11px]", h.hour === nowHour ? "font-semibold" : "text-muted")}>{h.hour}</span>
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}

// ---- stock clerk ---------------------------------------------------------

export function StockDashboard({ data, canReorder }: { data: StockData; canReorder: boolean }) {
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <ActionLink href="/app/stock" icon={Truck} primary>Receive or adjust stock</ActionLink>
        <ActionLink href="/app/products" icon={Package}>Products</ActionLink>
        {canReorder && <ActionLink href="/app/analytics/reorder" icon={ClipboardList}>Reorder list</ActionLink>}
      </div>
      <section aria-label="Stock health" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Running low" value={data.low.length} note="Out, or out within a week" tone={data.low.length ? "alert" : undefined} />
        <Stat label="Below zero" value={data.counts.negative} note="Sold more than received: record deliveries" tone={data.counts.negative ? "alert" : undefined} />
        <Stat label="Not selling" value={data.counts.dead} note="In stock, no sale for 60 days" />
        <Stat label="No reorder level" value={data.counts.noReorderLevel} note={`of ${data.counts.products} products`} />
      </section>
      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="Running low" link={{ href: "/app/stock", label: "Stock" }}>
          {data.low.length === 0 ? <Empty>Nothing is running low.</Empty> : (
            <table className="w-full text-sm">
              <thead className="text-left text-muted"><tr className="border-t border-line"><th className="px-5 py-2 font-medium">Product</th><th className="py-2 text-right font-medium">In stock</th><th className="py-2 text-right font-medium">Sells a day</th><th className="px-5 py-2 text-right font-medium">Lasts</th></tr></thead>
              <tbody>
                {data.low.map((p) => (
                  <tr key={p.id} className="border-t border-line">
                    <td className="px-5 py-3 font-medium">{p.name}</td>
                    <td className={cn("py-3 text-right tabular-nums", p.onHand <= 0 && "text-red-700")}>{qty(p.onHand)} {p.unit}</td>
                    <td className="py-3 text-right tabular-nums text-muted">{qty(p.perDay)}</td>
                    <td className="px-5 py-3 text-right font-semibold">
                      {p.onHand <= 0 ? <span className="text-red-700">Out of stock</span> : p.daysLeft == null ? "Below reorder level" : p.daysLeft < 1 ? <span className="text-red-700">Under a day</span> : `${Math.floor(p.daysLeft)} days`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
        <Panel title="Latest stock changes" link={{ href: "/app/stock", label: "Stock" }}>
          {data.movements.length === 0 ? <Empty>No deliveries or adjustments yet.</Empty> : (
            <ul>
              {data.movements.map((m, i) => (
                <li key={i} className="flex items-center justify-between gap-4 border-t border-line px-5 py-3 text-sm">
                  <span className="min-w-0">
                    <span className="font-medium">{m.product}</span>
                    <span className="block truncate text-muted">{KIND_LABEL[m.kind] ?? m.kind} · {dayTime(m.at)}{m.note ? ` · ${m.note}` : ""}</span>
                  </span>
                  <span className={cn("shrink-0 font-semibold tabular-nums", m.quantity < 0 ? "text-red-700" : "text-teal")}>{m.quantity > 0 ? "+" : ""}{qty(m.quantity)} {m.unit}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}

// ---- accountant ----------------------------------------------------------

export function AccountantDashboard({ data }: { data: AccountantData }) {
  const monthName = new Date().toLocaleDateString("en-KE", { month: "long", year: "numeric", timeZone: "Africa/Nairobi" });
  const problems = data.etims.pending + data.etims.rejected;
  return (
    <>
      <div className="flex flex-wrap gap-2"><ActionLink href="/app/sales" icon={FileText} primary>Sales and invoices</ActionLink></div>
      <section aria-label={`${monthName} so far`} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label={`Net sales, ${monthName}`} value={kes(data.month.net)} note={`${data.month.receipts} receipts`} />
        <Stat label="Credit notes" value={kes(data.month.credits)} note={`from ${kes(data.month.gross)} gross`} />
        <Stat label="Output VAT" value={kes(data.month.vat)} note="Net of credit notes" />
        <Stat label="eTIMS not signed" value={problems} tone={data.etims.rejected ? "alert" : undefined}
          note={`${data.etims.signed} signed · ${data.etims.pending} waiting · ${data.etims.rejected} rejected`} />
      </section>
      {data.etims.rejected > 0 && (
        <p role="alert" className="flex items-center gap-2 rounded-lg border border-amber bg-amber/10 p-3 text-sm">
          <AlertTriangle size={16} aria-hidden="true" /> {data.etims.rejected} invoice{data.etims.rejected === 1 ? " was" : "s were"} rejected by KRA this month and must be fixed before filing.
        </p>
      )}
      <div className="grid gap-6 xl:grid-cols-3">
        <Panel title="VAT by tax type" className="xl:col-span-2">
          {data.vatByType.length === 0 ? <Empty>No sales this month.</Empty> : (
            <table className="w-full text-sm">
              <thead className="text-left text-muted"><tr className="border-t border-line"><th className="px-5 py-2 font-medium">Tax type</th><th className="py-2 text-right font-medium">Taxable amount</th><th className="px-5 py-2 text-right font-medium">VAT</th></tr></thead>
              <tbody>
                {data.vatByType.map((v) => (
                  <tr key={v.taxType} className="border-t border-line">
                    <td className="px-5 py-3"><span className="font-medium">{v.taxType}</span> <span className="text-muted">{TAX_TYPES[v.taxType as TaxType]?.label ?? ""}</span></td>
                    <td className="py-3 text-right tabular-nums">{kes(v.taxable)}</td>
                    <td className="px-5 py-3 text-right font-semibold tabular-nums">{kes(v.tax)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
        <Card>
          <h2 className="font-display text-lg font-bold">Money in by method</h2>
          <p className="text-sm text-muted">{monthName}, net of refunds. Match against bank and M-Pesa statements.</p>
          <PaymentMix mix={data.mix} />
        </Card>
      </div>
      <Panel title="Last 6 months">
        {data.months.length === 0 ? <Empty>No sales yet.</Empty> : (
          <table className="w-full text-sm">
            <thead className="text-left text-muted"><tr className="border-t border-line"><th className="px-5 py-2 font-medium">Month</th><th className="py-2 text-right font-medium">Net sales</th><th className="px-5 py-2 text-right font-medium">Output VAT</th></tr></thead>
            <tbody>
              {data.months.map((m) => (
                <tr key={m.month} className="border-t border-line">
                  <td className="px-5 py-3 font-medium">{new Date(`${m.month}-01T00:00:00Z`).toLocaleDateString("en-KE", { month: "long", year: "numeric", timeZone: "UTC" })}</td>
                  <td className="py-3 text-right tabular-nums">{kes(m.net)}</td>
                  <td className="px-5 py-3 text-right tabular-nums">{kes(m.vat)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </>
  );
}
