import Link from "next/link";
import { getDb, withTenant } from "@tecler/db";
import { kenyaToday, listCustomerInvoices, listCustomers } from "@tecler/module-crm/server";
import { Card } from "@/components/ui/card";
import { ActionForm, Field, SelectField } from "@/components/form-kit";
import { LinesEditor } from "@/components/lines-editor";
import { fmtDate, productOptions } from "@/lib/options";
import { kes } from "@/lib/utils";
import { can, requirePermission } from "@/lib/session";
import { addInvoiceAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function Invoices({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const { show } = await searchParams;
  const openOnly = show !== "all";
  const shop = await requirePermission("crm.receivables");
  const today = kenyaToday();
  const { rows, custs, prods } = await withTenant(getDb(), shop.orgId, async (tx) => ({
    rows: await listCustomerInvoices(tx, { openOnly }),
    custs: await listCustomers(tx),
    prods: await productOptions(tx, shop.branchId),
  }));
  const canInvoice = can(shop, "crm.invoice");
  const canDeliver = can(shop, "pos.deliver");
  const canCredit = can(shop, "pos.refund");
  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="font-display text-3xl font-bold">Invoices</h1>
        <p className="text-sm text-muted">Invoice a registered customer on credit. Stock goes down, the invoice is signed with KRA eTIMS like any sale, and the amount goes on the customer's account until they pay.</p>
      </header>
      {canInvoice && (
        <Card>
          <h2 className="mb-4 font-display text-lg font-bold">New invoice on credit</h2>
          <ActionForm action={addInvoiceAction} submit="Save invoice">
            <SelectField
              label="Customer"
              name="customerId"
              required
              placeholder="Choose"
              options={custs.map((c) => ({ value: c.id, label: `${c.name}${c.creditLimit ? ` · limit ${kes(Number(c.creditLimit))}` : ""}` }))}
            />
            <Field label="Due date (optional)" name="dueDate" type="date" min={today} />
            <SelectField label="From branch" name="branchId" defaultValue={shop.branchId} options={shop.branches.map((b) => ({ value: b.id, label: b.name }))} />
            <LinesEditor products={prods} selling costLabel="Unit price" />
          </ActionForm>
        </Card>
      )}
      <nav className="flex gap-4 text-sm">
        <Link className={openOnly ? "font-semibold" : "text-teal underline"} href="/app/customers/invoices">Unpaid</Link>
        <Link className={!openOnly ? "font-semibold" : "text-teal underline"} href="/app/customers/invoices?show=all">All invoices</Link>
      </nav>
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[800px] text-left text-sm">
          <thead className="border-b border-line text-muted">
            <tr><th className="p-3">Invoice</th><th className="p-3">Date</th><th className="p-3">Customer</th><th className="p-3">Due</th><th className="p-3 text-right">On account</th><th className="p-3 text-right">Still owed</th></tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-muted">{openOnly ? "No unpaid invoices." : "No invoices yet."}</td></tr>}
            {rows.map((r) => {
              const owed = Number(r.onAccount) - Number(r.paidOnAccount);
              const overdue = owed > 0 && r.dueDate != null && r.dueDate < today;
              return (
                <tr key={r.id} className="border-b border-line last:border-0">
                  <td className="p-3 font-medium"><Link className="text-teal underline" target="_blank" href={`/print/sale/${r.id}?as=invoice`}>{r.number}</Link>{r.etimsStatus === "pending" && <span className="text-muted"> · eTIMS pending</span>}{canDeliver && <> · <Link className="text-teal underline" href={`/app/deliveries/new?sale=${r.id}`}>Deliver</Link></>}{canCredit && Number(r.credited) < Number(r.onAccount) && <> · <Link className="text-teal underline" href={`/app/sales/${r.id}#return`}>Return goods</Link></>}</td>
                  <td className="p-3">{fmtDate(r.soldAt)}</td>
                  <td className="p-3">{r.customerName}</td>
                  <td className={overdue ? "p-3 font-semibold text-red-700" : "p-3"}>{fmtDate(r.dueDate)}{overdue ? " · overdue" : ""}</td>
                  <td className="p-3 text-right">{kes(Number(r.onAccount))}{Number(r.credited) > 0 && <><br /><span className="text-muted">{kes(Number(r.credited))} credited</span></>}</td>
                  <td className="p-3 text-right">{owed > 0 ? kes(owed) : Number(r.credited) >= Number(r.onAccount) ? "Credited" : "Paid"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
