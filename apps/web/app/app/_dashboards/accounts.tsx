import { ChartColumn, ReceiptText } from "lucide-react";
import { TAX_TYPES } from "@tecler/core";
import { getDb, withTenant } from "@tecler/db";
import { Card } from "@/components/ui/card";
import { loadAccounts } from "@/lib/role-dashboards";
import { can, type ShopContext } from "@/lib/session";
import { kes } from "@/lib/utils";
import { ETIMS_LABEL, Greeting, Panel, PaymentMix, Stat, type QuickAction } from "./shared";

/** Accountants: month to date for the books and the KRA return. */
export async function AccountsDashboard({ shop, denied }: { shop: ShopContext; denied: boolean }) {
  const d = await withTenant(getDb(), shop.orgId, (tx) => loadAccounts(tx, shop.branches.map((b) => b.id)));
  const actions: QuickAction[] = [
    ...(can(shop, "pos.reports") ? [{ label: "Sales", href: "/app/sales", icon: ReceiptText, primary: true }] : []),
    ...(can(shop, "analytics.view") ? [{ label: "Product performance", href: "/app/analytics", icon: ChartColumn }] : []),
  ];
  const change = d.lastMonthGross ? ((d.month.gross - d.lastMonthGross) / d.lastMonthGross) * 100 : null;
  const profit = d.month.cost == null ? null : d.month.taxable - d.month.cost * (d.month.gross ? d.month.taxable / d.month.gross : 1);
  const unsigned = d.etims.filter((e) => e.status === "pending" || e.status === "rejected").reduce((s, e) => s + e.count, 0);

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <Greeting shop={shop} subtitle={`Books for ${d.month.label}`} actions={actions} denied={denied} />

      <section aria-label="Month to date" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Sales this month" value={kes(d.month.gross)} note={change == null ? `${d.month.receipts} receipts` : `${change >= 0 ? "Up" : "Down"} ${Math.abs(change).toFixed(0)}% on the same days last month`} />
        <Stat label="VAT collected" value={kes(d.month.tax)} note={`On ${kes(d.month.taxable)} before VAT`} />
        <Stat label="Gross profit" value={profit == null ? "—" : kes(profit)} note={profit == null ? "Some products have no cost price" : "Excluding VAT, at current cost prices"} />
        <Stat label="Not signed by KRA" value={String(unsigned)} note={d.month.refunds ? `Refunds: ${kes(d.month.refunds)}` : "Receipts pending or rejected"} tone={unsigned ? "warn" : undefined} />
      </section>

      <div className="grid gap-6 xl:grid-cols-3">
        <Panel title="VAT by tax type" className="xl:col-span-2">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted">
              <tr><th className="px-5 pb-2 font-medium">Tax type</th><th className="pb-2 text-right font-medium">Before VAT</th><th className="pb-2 text-right font-medium">VAT</th><th className="px-5 pb-2 text-right font-medium">Total</th></tr>
            </thead>
            <tbody>
              {d.vat.length === 0 && <tr><td colSpan={4} className="px-5 pb-5 text-muted">No sales this month.</td></tr>}
              {d.vat.map((v) => {
                const t = TAX_TYPES[v.taxType as keyof typeof TAX_TYPES];
                return (
                  <tr key={v.taxType} className="border-t border-line">
                    <td className="px-5 py-2.5"><span className="font-semibold">{v.taxType}</span> <span className="text-muted">{t ? `${t.label}${t.rate ? `, ${t.rate}%` : ""}` : ""}</span></td>
                    <td className="py-2.5 text-right tabular-nums">{kes(v.taxable)}</td>
                    <td className="py-2.5 text-right tabular-nums">{kes(v.tax)}</td>
                    <td className="px-5 py-2.5 text-right font-semibold tabular-nums">{kes(v.gross)}</td>
                  </tr>
                );
              })}
            </tbody>
            {d.vat.length > 0 && (
              <tfoot>
                <tr className="border-t-2 border-line font-semibold">
                  <td className="px-5 py-2.5">Total</td>
                  <td className="py-2.5 text-right tabular-nums">{kes(d.month.taxable)}</td>
                  <td className="py-2.5 text-right tabular-nums">{kes(d.month.tax)}</td>
                  <td className="px-5 py-2.5 text-right tabular-nums">{kes(d.month.gross)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </Panel>
        <div className="flex flex-col gap-6">
          <Card>
            <h2 className="font-display text-lg font-bold">Payments this month</h2>
            <PaymentMix mix={d.payments} />
          </Card>
          <Card>
            <h2 className="font-display text-lg font-bold">KRA eTIMS</h2>
            <ul className="mt-3 flex flex-col gap-2 text-sm">
              {d.etims.length === 0 && <li className="text-muted">No receipts this month.</li>}
              {d.etims.map((e) => (
                <li key={e.status} className="flex items-center justify-between">
                  <span>{ETIMS_LABEL[e.status] ?? e.status}</span>
                  <span><span className="font-semibold tabular-nums">{e.count}</span> <span className="text-muted">{kes(e.amount)}</span></span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>

      <Panel title="Daily totals">
        <div className="max-h-96 overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-white text-left text-xs text-muted">
              <tr><th className="px-5 pb-2 font-medium">Day</th><th className="pb-2 text-right font-medium">Receipts</th><th className="pb-2 text-right font-medium">VAT</th><th className="px-5 pb-2 text-right font-medium">Sales</th></tr>
            </thead>
            <tbody>
              {d.days.map((x) => (
                <tr key={x.day} className="border-t border-line">
                  <td className="px-5 py-2">{new Date(`${x.day}T12:00:00+03:00`).toLocaleDateString("en-KE", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Nairobi" })}</td>
                  <td className="py-2 text-right tabular-nums">{x.receipts}</td>
                  <td className="py-2 text-right tabular-nums">{kes(x.tax)}</td>
                  <td className="px-5 py-2 text-right font-semibold tabular-nums">{kes(x.gross)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
