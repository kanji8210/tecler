import Link from "next/link";
import { getDb, withTenant } from "@tecler/db";
import { PAYMENT_METHODS } from "@tecler/module-procurement";
import { kenyaToday, listSupplierBills, listSupplierPayments, listSuppliers } from "@tecler/module-procurement/server";
import { Card } from "@/components/ui/card";
import { ActionForm, ButtonForm, Field, SelectField } from "@/components/form-kit";
import { fmtDate } from "@/lib/options";
import { SUPPLIER_PAYMENT_STATUS } from "@/lib/labels";
import { kes } from "@/lib/utils";
import { can, requirePermission } from "@/lib/session";
import { addPaymentAction, applyOnAccountAction, voidPaymentAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function Payments() {
  const shop = await requirePermission("procurement.payables");
  const { rows, sups, open } = await withTenant(getDb(), shop.orgId, async (tx) => ({
    rows: await listSupplierPayments(tx),
    sups: await listSuppliers(tx),
    open: await listSupplierBills(tx, { openOnly: true }),
  }));
  const canPay = can(shop, "procurement.bills");
  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="font-display text-3xl font-bold">Supplier payments</h1>
        <p className="text-sm text-muted">Record money paid to suppliers. A payment settles the oldest unpaid bills first unless you pick one; anything left over is held for the next bill.</p>
      </header>
      {canPay && (
        <Card>
          <h2 className="mb-4 font-display text-lg font-bold">Record a payment</h2>
          <ActionForm action={addPaymentAction} submit="Save payment">
            <SelectField label="Supplier" name="supplierId" required placeholder="Choose" options={sups.map((s) => ({ value: s.id, label: s.name }))} />
            <Field label="Paid on" name="paidOn" type="date" required defaultValue={kenyaToday()} />
            <SelectField label="Paid by" name="method" defaultValue="mpesa" options={Object.entries(PAYMENT_METHODS).map(([value, label]) => ({ value, label }))} />
            <Field label="M-Pesa code, bank ref or cheque no." name="reference" />
            <Field label="Amount (KES)" name="amount" type="number" step="0.01" min="0.01" required />
            <SelectField
              label="Bill (optional)"
              name="billId"
              placeholder="Oldest bills first"
              options={open.map((b) => ({ value: b.id, label: `${b.supplierName}: ${b.number} · ${kes(Number(b.total) - Number(b.paidAmount))} owed` }))}
            />
            <Field label="Note" name="note" className="sm:col-span-2" />
          </ActionForm>
        </Card>
      )}
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[880px] text-left text-sm">
          <thead className="border-b border-line text-muted">
            <tr><th className="p-3">Payment</th><th className="p-3">Date</th><th className="p-3">Supplier</th><th className="p-3">Paid by</th><th className="p-3">Bills settled</th><th className="p-3 text-right">Amount</th><th className="p-3 text-right">On account</th>{canPay && <th className="p-3" />}</tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={8} className="p-6 text-center text-muted">No payments yet.</td></tr>}
            {rows.map((p) => {
              const onAccount = p.status === "posted" ? Number(p.amount) - Number(p.allocated) : 0;
              return (
                <tr key={p.id} className="border-b border-line last:border-0 align-top">
                  <td className="p-3 font-medium"><Link className="text-teal underline" target="_blank" href={`/print/supplier-payment/${p.id}`}>{p.number}</Link>{p.status === "void" && <span className="text-muted"> · {SUPPLIER_PAYMENT_STATUS.void}</span>}</td>
                  <td className="p-3">{fmtDate(p.paidOn)}</td>
                  <td className="p-3">{p.supplierName}</td>
                  <td className="p-3">{PAYMENT_METHODS[p.method as keyof typeof PAYMENT_METHODS] ?? p.method}{p.reference ? ` · ${p.reference}` : ""}</td>
                  <td className="p-3">{p.bills ?? "—"}</td>
                  <td className="p-3 text-right">{kes(Number(p.amount))}</td>
                  <td className="p-3 text-right">{onAccount > 0 ? kes(onAccount) : "—"}</td>
                  {canPay && (
                    <td className="p-3">
                      {p.status === "posted" && (
                        <div className="flex flex-wrap gap-2">
                          {onAccount > 0 && <ButtonForm action={applyOnAccountAction} label="Apply to bills" hidden={{ id: p.id }} />}
                          <ButtonForm action={voidPaymentAction} label="Void" hidden={{ id: p.id }} confirm={`Void ${p.number}? The bills it paid will show as owed again.`} />
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
