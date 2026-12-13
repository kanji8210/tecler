import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb, withTenant } from "@tecler/db";
import { getPurchaseOrder, getSupplier } from "@tecler/module-procurement/server";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ButtonForm } from "@/components/form-kit";
import { fmtDate } from "@/lib/options";
import { kes } from "@/lib/utils";
import { can, requirePermission } from "@/lib/session";
import { orderStatusAction } from "../../actions";
import { PO_STATUS as STATUS_LABEL } from "@/lib/labels";

export const dynamic = "force-dynamic";

export default async function Order({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const shop = await requirePermission("procurement.view");
  const data = await withTenant(getDb(), shop.orgId, async (tx) => {
    const po = await getPurchaseOrder(tx, id);
    return po ? { po, supplier: await getSupplier(tx, po.supplierId) } : null;
  });
  if (!data) notFound();
  const { po, supplier } = data;
  const open = po.status === "draft" || po.status === "sent" || po.status === "partly_received";
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold">{po.number}</h1>
          <p className="text-sm text-muted">{supplier?.name} · {STATUS_LABEL[po.status]} · expected {fmtDate(po.expectedAt)}</p>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          <Button asChild variant="outline" size="sm"><Link href={`/print/purchase-order/${po.id}`} target="_blank">Print LPO</Link></Button>
          {can(shop, "procurement.order") && po.status === "draft" && <ButtonForm action={orderStatusAction} label="Mark as sent" hidden={{ id: po.id, status: "sent" }} />}
          {open && can(shop, "procurement.receive") && <Button asChild size="sm"><Link href={`/app/procurement/receipts?po=${po.id}`}>Receive delivery</Link></Button>}
          {can(shop, "procurement.order") && (po.status === "draft" || po.status === "sent") && <ButtonForm action={orderStatusAction} label="Cancel order" variant="ghost" hidden={{ id: po.id, status: "cancelled" }} confirm="Cancel this purchase order?" />}
        </div>
      </header>
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead className="border-b border-line text-muted"><tr><th className="p-3">Product</th><th className="p-3 text-right">Ordered</th><th className="p-3 text-right">Received</th><th className="p-3 text-right">Unit cost</th><th className="p-3 text-right">Amount</th></tr></thead>
          <tbody>
            {po.lines.map((l) => (
              <tr key={l.id} className="border-b border-line last:border-0">
                <td className="p-3 font-medium">{l.name}</td>
                <td className="p-3 text-right">{Number(l.quantity)} {l.unit}</td>
                <td className="p-3 text-right">{Number(l.receivedQty)}</td>
                <td className="p-3 text-right">{kes(Number(l.unitCost))}</td>
                <td className="p-3 text-right">{kes(Number(l.quantity) * Number(l.unitCost))}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><td colSpan={4} className="p-3 text-right font-semibold">Total</td><td className="p-3 text-right font-semibold">{kes(Number(po.total))}</td></tr></tfoot>
        </table>
      </Card>
      {po.note && <p className="text-sm text-muted">Note: {po.note}</p>}
    </div>
  );
}
