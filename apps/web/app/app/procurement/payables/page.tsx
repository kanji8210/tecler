import Link from "next/link";
import { getDb, withTenant } from "@tecler/db";
import { kenyaToday, payablesAgeing } from "@tecler/module-procurement/server";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { fmtDate } from "@/lib/options";
import { kes } from "@/lib/utils";
import { requirePermission } from "@/lib/session";

export const dynamic = "force-dynamic";

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const cell = (n: number) => (Math.abs(n) < 0.01 ? "—" : kes(n));

export default async function Payables({ searchParams }: { searchParams: Promise<{ asOf?: string }> }) {
  const q = await searchParams;
  const asOf = q.asOf && ISO.test(q.asOf) ? q.asOf : kenyaToday();
  const shop = await requirePermission("procurement.payables");
  const rows = await withTenant(getDb(), shop.orgId, (tx) => payablesAgeing(tx, asOf));
  const sum = (k: "notDue" | "days1to30" | "days31to60" | "days61to90" | "over90" | "credits" | "balance" | "unbilled") => rows.reduce((s, r) => s + r[k], 0);
  const overdue = sum("days1to30") + sum("days31to60") + sum("days61to90") + sum("over90");
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold">Owed to suppliers</h1>
          <p className="text-sm text-muted">What you owe each supplier on {fmtDate(asOf)}, by how long it is past the due date. Click a supplier for their statement.</p>
        </div>
        <form className="flex items-end gap-2" method="get">
          <label className="flex flex-col gap-1 text-sm">As of<input type="date" name="asOf" defaultValue={asOf} className="min-h-11 rounded-lg border border-line px-3" /></label>
          <Button type="submit" variant="outline">Show</Button>
        </form>
      </header>
      <div className="grid gap-4 sm:grid-cols-3">
        <Card><p className="text-sm text-muted">Total owed</p><p className="font-display text-2xl font-bold">{kes(sum("balance"))}</p></Card>
        <Card><p className="text-sm text-muted">Past the due date</p><p className={overdue > 0 ? "font-display text-2xl font-bold text-red-700" : "font-display text-2xl font-bold"}>{kes(overdue)}</p></Card>
        <Card><p className="text-sm text-muted">Delivered, no invoice entered yet</p><p className="font-display text-2xl font-bold">{kes(sum("unbilled"))}</p></Card>
      </div>
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[960px] text-left text-sm">
          <thead className="border-b border-line text-muted">
            <tr>
              <th className="p-3">Supplier</th><th className="p-3 text-right">Not yet due</th><th className="p-3 text-right">1–30 days late</th><th className="p-3 text-right">31–60</th>
              <th className="p-3 text-right">61–90</th><th className="p-3 text-right">Over 90</th><th className="p-3 text-right">Credits</th><th className="p-3 text-right">Balance</th><th className="p-3 text-right">Not billed yet</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={9} className="p-6 text-center text-muted">You owe no supplier anything.</td></tr>}
            {rows.map((r) => (
              <tr key={r.supplierId} className="border-b border-line last:border-0">
                <td className="p-3 font-medium"><Link className="text-teal underline" target="_blank" href={`/print/supplier-statement/${r.supplierId}?to=${asOf}`}>{r.supplierName}</Link></td>
                <td className="p-3 text-right">{cell(r.notDue)}</td>
                <td className="p-3 text-right">{cell(r.days1to30)}</td>
                <td className="p-3 text-right">{cell(r.days31to60)}</td>
                <td className="p-3 text-right">{cell(r.days61to90)}</td>
                <td className="p-3 text-right">{cell(r.over90)}</td>
                <td className="p-3 text-right">{cell(r.credits)}</td>
                <td className="p-3 text-right font-semibold">{kes(r.balance)}</td>
                <td className="p-3 text-right">{cell(r.unbilled)}</td>
              </tr>
            ))}
          </tbody>
          {rows.length > 0 && (
            <tfoot className="border-t-2 border-line font-semibold">
              <tr>
                <td className="p-3">Total</td>
                <td className="p-3 text-right">{cell(sum("notDue"))}</td>
                <td className="p-3 text-right">{cell(sum("days1to30"))}</td>
                <td className="p-3 text-right">{cell(sum("days31to60"))}</td>
                <td className="p-3 text-right">{cell(sum("days61to90"))}</td>
                <td className="p-3 text-right">{cell(sum("over90"))}</td>
                <td className="p-3 text-right">{cell(sum("credits"))}</td>
                <td className="p-3 text-right">{kes(sum("balance"))}</td>
                <td className="p-3 text-right">{cell(sum("unbilled"))}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </Card>
    </div>
  );
}
