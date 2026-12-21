import Link from "next/link";
import { getDb, withTenant } from "@tecler/db";
import { RECEIPT_METHODS } from "@tecler/module-crm";
import { kenyaToday, listCustomerInvoices, listCustomerPayments, listCustomers } from "@tecler/module-crm/server";
import { Card } from "@/components/ui/card";
import { ActionForm, ButtonForm, Field, SelectField } from "@/components/form-kit";
import { fmtDate } from "@/lib/options";
import { kes } from "@/lib/utils";
import { can, requirePermission } from "@/lib/session";
import { addCustomerPaymentAction, applyCustomerOnAccountAction, voidCustomerPaymentAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function CustomerPayments() {
  const shop = await requirePermission("crm.receivables");
  const { rows, custs, open } = await withTenant(getDb(), shop.orgId, async (tx) => ({
    rows: await listCustomerPayments(tx),
    custs: await listCustomers(tx),
    open: await listCustomerInvoices(tx, { openOnly: true }),
  }));
  const canReceive = can(shop, "crm.invoice");
  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="font-display text-3xl font-bold">Customer payments</h1>
        <p className="text-sm text-muted">Record money customers pay towards their account. A payment settles their oldest invoices first unless you pick one; anything extra is kept for their next invoice.</p>
      </header>
      {canReceive && (
        <Card>
          <h2 className="mb-4 font-display text-lg font-bold">Record a payment</h2>
          <ActionForm action={addCustomerPaymentAction} submit="Save payment">
            <SelectField label="Customer" name="customerId" required placeholder="Choose" options={custs.map((c) => ({ value: c.id, label: c.name }))} />
            <Field label="Received on" name="receivedOn" type="date" required defaultValue={kenyaToday()} />
            <SelectField label="Paid by" name="method" defaultValue="mpesa" options={Object.entries(RECEIPT_METHODS).map(([value, label]) => ({ value, label }))} />
            <Field label="M-Pesa code, bank ref or cheque no." name="reference" />
            <Field label="Amount (KES)" name="amount" type="number" step="0.01" min="0.01" required />
            <SelectField
              label="Invoice (optional)"
              name="saleId"
              placeholder="Oldest invoices first"
              options={open.map((i) => ({ value: i.id, label: `${i.customerName}: ${i.number} · ${kes(Number(i.onAccount) - Number(i.paidOnAccount))} owed` }))}
            />
            <Field label="Note" name="note" className="sm:col-span-2" />
          </ActionForm>
        </Card>
      )}
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[880px] text-left text-sm">
          <thead className="border-b border-line text-muted">
            <tr><th className="p-3">Receipt</th><th className="p-3">Date</th><th className="p-3">Customer</th><th className="p-3">Paid by</th><th className="p-3">Invoices settled</th><th className="p-3 text-right">Amount</th><th className="p-3 text-right">On account</th>{canReceive && <th className="p-3" />}</tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={8} className="p-6 text-center text-muted">No payments yet.</td></tr>}
            {rows.map((p) => {
              const onAccount = p.status === "posted" ? Number(p.amount) - Number(p.allocated) : 0;
              return (
                <tr key={p.id} className="border-b border-line last:border-0 align-top">
                  <td className="p-3 font-medium"><Link className="text-teal underline" target="_blank" href={`/print/customer-payment/${p.id}`}>{p.number}</Link>{p.status === "void" && <span className="text-muted"> · Void</span>}</td>
                  <td className="p-3">{fmtDate(p.receivedOn)}</td>
                  <td className="p-3">{p.customerName}</td>
                  <td className="p-3">{RECEIPT_METHODS[p.method as keyof typeof RECEIPT_METHODS] ?? p.method}{p.reference ? ` · ${p.reference}` : ""}</td>
                  <td className="p-3">{p.invoices ?? "—"}</td>
                  <td className="p-3 text-right">{kes(Number(p.amount))}</td>
                  <td className="p-3 text-right">{onAccount > 0 ? kes(onAccount) : "—"}</td>
                  {canReceive && (
                    <td className="p-3">
                      {p.status === "posted" && (
                        <div className="flex flex-wrap gap-2">
                          {onAccount > 0 && <ButtonForm action={applyCustomerOnAccountAction} label="Apply to invoices" hidden={{ id: p.id }} />}
                          <ButtonForm action={voidCustomerPaymentAction} label="Void" hidden={{ id: p.id }} confirm={`Void ${p.number}? The invoices it paid will show as owed again.`} />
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
