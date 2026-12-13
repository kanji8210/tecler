import { Card } from "@/components/ui/card";
import { kes } from "@/lib/utils";
import { requireShop } from "@/lib/session";
import { getDb, withTenant } from "@tecler/db";
import { recentSales } from "@tecler/module-pos/server";

export const dynamic = "force-dynamic";

export default async function Sales() {
  const shop = await requireShop();
  const rows = await withTenant(getDb(), shop.orgId, (tx) => recentSales(tx, 100));
  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-display text-3xl font-bold">Sales</h1>
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b border-line text-muted">
            <tr><th className="p-3">Time</th><th className="p-3">Till</th><th className="p-3">Buyer PIN</th><th className="p-3">KRA</th><th className="p-3 text-right">Total</th><th className="p-3">Documents</th></tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-muted">No sales yet. Open the till to make one.</td></tr>}
            {rows.map((s) => (
              <tr key={s.id} className="border-b border-line last:border-0">
                <td className="p-3">{s.soldAt.toLocaleString("en-KE", { timeZone: "Africa/Nairobi" })}</td>
                <td className="p-3 text-muted">{s.deviceId.slice(0, 8)}</td>
                <td className="p-3">{s.buyerPin ?? "—"}</td>
                <td className="p-3">{s.etimsStatus}</td>
                <td className="p-3 text-right font-medium">{kes(Number(s.total))}</td>
                <td className="p-3 space-x-3 whitespace-nowrap">
                  <a className="text-teal underline" target="_blank" href={`/print/sale/${s.id}?as=receipt`}>Receipt</a>
                  <a className="text-teal underline" target="_blank" href={`/print/sale/${s.id}?as=invoice`}>Invoice</a>
                  <a className="text-teal underline" target="_blank" href={`/print/sale/${s.id}?as=delivery`}>Delivery note</a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
