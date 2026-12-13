import Link from "next/link";
import { getDb, withTenant } from "@tecler/db";
import { listPurchaseOrders } from "@tecler/module-procurement/server";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { fmtDate } from "@/lib/options";
import { kes } from "@/lib/utils";
import { PO_STATUS as STATUS_LABEL } from "@/lib/labels";
import { can, requirePermission } from "@/lib/session";

export const dynamic = "force-dynamic";


export default async function Orders() {
  const shop = await requirePermission("procurement.view");
  const rows = await withTenant(getDb(), shop.orgId, (tx) => listPurchaseOrders(tx));
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold">Purchase orders</h1>
          <p className="text-sm text-muted">Order from suppliers, print or send the LPO, then receive against it.</p>
        </div>
        {can(shop, "procurement.order") && <Button asChild><Link href="/app/procurement/orders/new">New purchase order</Link></Button>}
      </header>
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b border-line text-muted">
            <tr><th className="p-3">Number</th><th className="p-3">Supplier</th><th className="p-3">Status</th><th className="p-3">Expected</th><th className="p-3 text-right">Total</th></tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={5} className="p-6 text-center text-muted">No purchase orders yet. The reorder list under Insights tells you what to buy.</td></tr>}
            {rows.map((o) => (
              <tr key={o.id} className="border-b border-line last:border-0">
                <td className="p-3 font-medium"><Link className="text-teal underline" href={`/app/procurement/orders/${o.id}`}>{o.number}</Link></td>
                <td className="p-3">{o.supplierName}</td>
                <td className="p-3">{STATUS_LABEL[o.status]}</td>
                <td className="p-3">{fmtDate(o.expectedAt)}</td>
                <td className="p-3 text-right">{kes(Number(o.total))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
