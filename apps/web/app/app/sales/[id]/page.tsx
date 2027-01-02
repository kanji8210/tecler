import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb, withTenant } from "@tecler/db";
import { methodLabel, saleDetail } from "@tecler/module-pos/reports";
import { DELIVERY_STATUS, listDeliveries, type DeliveryStatus } from "@tecler/module-pos/deliveries";
import { refundableLines } from "@tecler/module-pos/till";
import { ActionForm, Field, SelectField } from "@/components/form-kit";
import { Card } from "@/components/ui/card";
import { salesAccess } from "@/lib/sales";
import { can, requirePermission } from "@/lib/session";
import { refundAction } from "../actions";
import { cn, kes } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function Sale({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ back?: string }> }) {
  const shop = await requirePermission("pos.reports");
  const { id } = await params;
  const access = salesAccess(shop);
  const { sale, refundable, deliveries } = await withTenant(getDb(), shop.orgId, async (tx) => {
    const sale = await saleDetail(tx, id, shop.branches.map((b) => b.id));
    return { sale, deliveries: sale ? await listDeliveries(tx, { branchIds: [sale.branchId], saleId: sale.id }) : [], refundable: sale && sale.status === "completed" && can(shop, "pos.refund") ? await refundableLines(tx, sale.id) : [] };
  });
  // Sellers only open their own sales.
  if (!sale || (access.ownOnly && sale.cashierId !== shop.userId)) notFound();
  const refund = sale.status === "credit_note";
  const onAccount = sale.onAccount > 0;
  // Coming from a delivery where the customer refused something: ?back=1:2 means 2 of line 1.
  const back = new Map(((await searchParams).back ?? "").split(",").map((p) => p.split(":").map(Number) as [number, number]));
  const sixMonthsAgo = new Date();
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
  const old = sale.soldAt < sixMonthsAgo;

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <Link href="/app/sales" className="text-sm text-teal underline">Back to sales</Link>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-3xl font-bold">{refund ? "Refund" : "Sale"} {kes(sale.total)}</h1>
          <p className="text-sm text-muted">
            {sale.soldAt.toLocaleString("en-KE", { timeZone: "Africa/Nairobi", dateStyle: "medium", timeStyle: "short" })} · {sale.branch} · {sale.cashier ?? "Unknown cashier"}
          </p>
        </div>
        <div className="flex gap-3 text-sm">
          <a className="text-teal underline" target="_blank" href={`/print/sale/${sale.id}?as=receipt`}>Receipt</a>
          <a className="text-teal underline" target="_blank" href={`/print/sale/${sale.id}?as=invoice`}>{refund ? "Credit note" : "Invoice"}</a>
          {!refund && can(shop, "pos.deliver") && <Link className="text-teal underline" href={`/app/deliveries/new?sale=${sale.id}`}>Deliver</Link>}
        </div>
      </header>

      <Card className="grid gap-3 text-sm sm:grid-cols-3">
        <div><p className="text-muted">Buyer</p><p className="font-medium">{sale.buyerName ?? "Walk-in"}{sale.buyerPin ? ` · ${sale.buyerPin}` : ""}</p></div>
        <div><p className="text-muted">KRA eTIMS</p><p className="font-medium">{sale.etimsStatus}{sale.etimsInvoiceNo ? ` · invoice #${sale.etimsInvoiceNo}` : ""}</p></div>
        <div><p className="text-muted">VAT</p><p className="font-medium">{kes(sale.totalTax)}</p></div>
        {sale.originalSaleId && (
          <div className="sm:col-span-3"><p className="text-muted">Refund of</p><Link href={`/app/sales/${sale.originalSaleId}`} className="font-medium text-teal underline">the original sale</Link></div>
        )}
      </Card>

      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead className="border-b border-line text-muted">
            <tr><th className="p-3">Item</th><th className="p-3">Section</th><th className="p-3 text-right">Qty</th><th className="p-3 text-right">Price</th><th className="p-3 text-right">Discount</th><th className="p-3 text-right">Total</th></tr>
          </thead>
          <tbody>
            {sale.lines.map((l, i) => (
              <tr key={i} className="border-b border-line last:border-0">
                <td className="p-3 font-medium">{l.name}</td>
                <td className="p-3">{l.section ?? <span className="text-muted">—</span>}</td>
                <td className="p-3 text-right">{l.quantity}</td>
                <td className="p-3 text-right">{kes(l.unitPrice)}</td>
                <td className="p-3 text-right">{l.discount ? kes(l.discount) : "—"}</td>
                <td className="p-3 text-right font-medium">{kes(l.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {deliveries.length > 0 && (
        <Card className="p-0">
          <h2 className="border-b border-line p-3 font-display font-semibold">Deliveries</h2>
          <ul>
            {deliveries.map((d) => (
              <li key={d.id} className="flex items-center justify-between border-b border-line p-3 text-sm last:border-0">
                <Link href={`/app/deliveries/${d.id}`} className="font-medium text-teal underline">{d.number}</Link>
                <span>{DELIVERY_STATUS[d.status as DeliveryStatus] ?? d.status}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {refundable.some((l) => l.left > 0) && (
        <Card id="return" className="flex flex-col gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold">{onAccount ? "Return goods on account" : "Refund items"}</h2>
            {old && <p className="text-sm font-semibold text-red-700">This sale is more than six months old. Kenyan VAT law normally allows a credit note only within six months of the invoice. Ask your accountant first.</p>}
            <p className="text-sm text-muted">Enter how many of each item {onAccount ? "the customer refused or brought back" : "the customer brought back"}. They go back into stock and a credit note is recorded against this sale. {onAccount && "The amount comes off what the customer owes. Anything they had already paid for these items is kept for their other invoices. Write off anything broken afterwards. "}Your limit is {shop.limits.refundMax >= Number.MAX_SAFE_INTEGER ? "unlimited" : kes(shop.limits.refundMax)}.</p>
          </div>
          <ActionForm action={refundAction} submit={onAccount ? "Record credit note" : "Record refund"} pendingLabel="Saving…">
            <input type="hidden" name="saleId" value={sale.id} />
            {refundable.map((l) => (
              <Field key={l.lineNo} label={`${l.name} (${l.left} of ${l.sold} left, ${kes(l.unitPrice)} each)`} name={`qty_${l.lineNo}`} type="number" min={0} max={l.left} step="any" defaultValue={Math.max(0, Math.min(back.get(l.lineNo) || 0, l.left))} disabled={l.left <= 0} className="sm:col-span-2" />
            ))}
            {!onAccount && <SelectField label="Money goes back by" name="method" options={[{ value: "cash", label: "Cash" }, { value: "mpesa", label: "M-Pesa" }, { value: "card", label: "Card reversal" }]} defaultValue={sale.payments[0]?.method === "mpesa" ? "mpesa" : sale.payments[0]?.method === "card" ? "card" : "cash"} />}
            {!onAccount && <Field label="M-Pesa code or card reference" name="reference" placeholder="Needed for M-Pesa and card" />}
            <Field label="Why is it coming back?" name="reason" required minLength={3} className="sm:col-span-2" placeholder="For example: expired, wrong size, damaged" />
          </ActionForm>
        </Card>
      )}

      <Card className="p-0">
        <h2 className="border-b border-line p-3 font-display font-semibold">Payments</h2>
        <ul>
          {sale.payments.map((p, i) => (
            <li key={i} className="flex items-center justify-between border-b border-line p-3 text-sm last:border-0">
              <span>{methodLabel(p.method)}{p.providerRef ? <span className="text-muted"> · {p.providerRef}</span> : null}</span>
              <span className={cn("font-medium", p.status !== "succeeded" && "text-red-700")}>{kes(p.amount)}{p.status !== "succeeded" ? ` (${p.status})` : ""}</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
