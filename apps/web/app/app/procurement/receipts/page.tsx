import Link from "next/link";
import { getDb, withTenant } from "@tecler/db";
import { getPurchaseOrder, listGoodsReceipts, listSuppliers } from "@tecler/module-procurement/server";
import { Card } from "@/components/ui/card";
import { ActionForm, Field, SelectField } from "@/components/form-kit";
import { LinesEditor } from "@/components/lines-editor";
import { fmtDateTime, productOptions } from "@/lib/options";
import { kes } from "@/lib/utils";
import { can, requirePermission } from "@/lib/session";
import { receiveGoodsAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function Receipts({ searchParams }: { searchParams: Promise<{ po?: string }> }) {
  const { po: poId } = await searchParams;
  const shop = await requirePermission("procurement.view");
  const { rows, sups, prods, po } = await withTenant(getDb(), shop.orgId, async (tx) => ({
    rows: await listGoodsReceipts(tx),
    sups: await listSuppliers(tx),
    prods: await productOptions(tx, shop.branchId),
    po: poId ? await getPurchaseOrder(tx, poId) : null,
  }));
  const remaining = po?.lines
    .map((l) => ({ productId: l.productId, quantity: String(Math.max(0, Number(l.quantity) - Number(l.receivedQty))), unitCost: String(Number(l.unitCost)) }))
    .filter((l) => Number(l.quantity) > 0);

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="font-display text-3xl font-bold">Receive goods</h1>
        <p className="text-sm text-muted">Book a delivery into stock. Check it against the supplier's invoice before you save.</p>
      </header>
      {can(shop, "procurement.receive") && (
        <Card>
          <h2 className="mb-4 font-display text-lg font-bold">{po ? `Delivery for ${po.number}` : "New delivery"}</h2>
          <ActionForm action={receiveGoodsAction} submit="Book into stock" key={po?.id ?? "free"}>
            {po && <input type="hidden" name="poId" value={po.id} />}
            {po ? <input type="hidden" name="supplierId" value={po.supplierId} /> : (
              <SelectField label="Supplier" name="supplierId" required placeholder="Choose" options={sups.map((s) => ({ value: s.id, label: s.name }))} />
            )}
            <SelectField label="Branch" name="branchId" defaultValue={po?.branchId ?? shop.branchId} options={shop.branches.map((b) => ({ value: b.id, label: b.name }))} />
            <Field label="Supplier invoice no." name="supplierInvoiceNo" />
            <Field label="Delivery note no." name="deliveryNoteNo" />
            <label className="col-span-full flex items-center gap-2 text-sm"><input type="checkbox" name="updateCostPrices" defaultChecked /> Update product cost prices to these costs</label>
            <LinesEditor products={prods} initial={remaining} />
          </ActionForm>
        </Card>
      )}
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b border-line text-muted"><tr><th className="p-3">GRN</th><th className="p-3">Received</th><th className="p-3">Supplier</th><th className="p-3">Invoice</th><th className="p-3">Order</th><th className="p-3 text-right">Value</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-muted">No deliveries booked yet.</td></tr>}
            {rows.map((g) => (
              <tr key={g.id} className="border-b border-line last:border-0">
                <td className="p-3 font-medium"><Link className="text-teal underline" target="_blank" href={`/print/goods-receipt/${g.id}`}>{g.number}</Link></td>
                <td className="p-3">{fmtDateTime(g.receivedAt)}</td>
                <td className="p-3">{g.supplierName}</td>
                <td className="p-3">{g.supplierInvoiceNo ?? "—"}</td>
                <td className="p-3">{g.poNumber ?? "—"}</td>
                <td className="p-3 text-right">{kes(Number(g.total))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
