import Link from "next/link";
import { getDb, withTenant } from "@tecler/db";
import { kenyaToday, listSupplierBills, listSuppliers, listUnbilledReceipts } from "@tecler/module-procurement/server";
import { Card } from "@/components/ui/card";
import { ActionForm, ButtonForm, Field, SelectField } from "@/components/form-kit";
import { fmtDate } from "@/lib/options";
import { BILL_STATUS } from "@/lib/labels";
import { kes } from "@/lib/utils";
import { can, requirePermission } from "@/lib/session";
import { addBillAction, voidBillAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function Bills({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const { show } = await searchParams;
  const openOnly = show !== "all";
  const shop = await requirePermission("procurement.payables");
  const today = kenyaToday();
  const { rows, sups, unbilled } = await withTenant(getDb(), shop.orgId, async (tx) => ({
    rows: await listSupplierBills(tx, { openOnly }),
    sups: await listSuppliers(tx),
    unbilled: await listUnbilledReceipts(tx),
  }));
  const canEnter = can(shop, "procurement.bills");
  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="font-display text-3xl font-bold">Supplier bills</h1>
        <p className="text-sm text-muted">Enter each supplier invoice and tick the deliveries it charges for. The due date comes from the supplier's payment terms unless you set one.</p>
      </header>
      {canEnter && (
        <Card>
          <h2 className="mb-4 font-display text-lg font-bold">Enter a supplier invoice</h2>
          <ActionForm action={addBillAction} submit="Save bill">
            <SelectField label="Supplier" name="supplierId" required placeholder="Choose" options={sups.map((s) => ({ value: s.id, label: s.name }))} />
            <Field label="Supplier's invoice no." name="supplierInvoiceNo" required />
            <Field label="Invoice date" name="invoiceDate" type="date" required defaultValue={today} />
            <Field label="Due date (optional)" name="dueDate" type="date" />
            <Field label="Invoice total (KES)" name="total" type="number" step="0.01" min="0.01" required />
            <Field label="VAT on the invoice (KES)" name="vatAmount" type="number" step="0.01" min="0" />
            <SelectField label="Branch" name="branchId" defaultValue={shop.branchId} options={shop.branches.map((b) => ({ value: b.id, label: b.name }))} />
            <Field label="Note" name="note" />
            <fieldset className="col-span-full">
              <legend className="mb-2 text-sm font-medium">Deliveries on this invoice</legend>
              {unbilled.length === 0 ? (
                <p className="text-sm text-muted">Every delivery is already on a bill. You can still save a bill with no delivery, for example for transport.</p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {unbilled.map((g) => (
                    <label key={g.id} className="flex items-start gap-2 rounded-lg border border-line p-2 text-sm">
                      <input type="checkbox" name="receiptIds" value={g.id} className="mt-1" />
                      <span>
                        <span className="font-medium">{g.number}</span> · {g.supplierName}
                        <br />
                        <span className="text-muted">{fmtDate(g.receivedAt)}{g.supplierInvoiceNo ? ` · inv ${g.supplierInvoiceNo}` : ""} · {kes(Number(g.total))}</span>
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </fieldset>
          </ActionForm>
        </Card>
      )}
      <nav className="flex gap-4 text-sm">
        <Link className={openOnly ? "font-semibold" : "text-teal underline"} href="/app/procurement/bills">Unpaid</Link>
        <Link className={!openOnly ? "font-semibold" : "text-teal underline"} href="/app/procurement/bills?show=all">All bills</Link>
      </nav>
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[880px] text-left text-sm">
          <thead className="border-b border-line text-muted">
            <tr><th className="p-3">Bill</th><th className="p-3">Supplier</th><th className="p-3">Deliveries</th><th className="p-3">Due</th><th className="p-3">Status</th><th className="p-3 text-right">Total</th><th className="p-3 text-right">Still owed</th>{canEnter && <th className="p-3" />}</tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={8} className="p-6 text-center text-muted">{openOnly ? "No unpaid bills." : "No bills yet."}</td></tr>}
            {rows.map((b) => {
              const owed = Number(b.total) - Number(b.paidAmount);
              const overdue = owed > 0 && b.status !== "void" && b.dueDate < today;
              const variance = b.receipts ? Number(b.total) - Number(b.matchedTotal) : 0;
              return (
                <tr key={b.id} className="border-b border-line last:border-0 align-top">
                  <td className="p-3 font-medium">{b.number}<br /><span className="font-normal text-muted">inv {b.supplierInvoiceNo} · {fmtDate(b.invoiceDate)}</span></td>
                  <td className="p-3">{b.supplierName}</td>
                  <td className="p-3">
                    {b.receipts ?? "—"}
                    {Math.abs(variance) >= 0.01 && <><br /><span className="text-amber-700">Invoice is {kes(Math.abs(variance))} {variance > 0 ? "more" : "less"} than the deliveries</span></>}
                  </td>
                  <td className={overdue ? "p-3 font-semibold text-red-700" : "p-3"}>{fmtDate(b.dueDate)}{overdue ? " · overdue" : ""}</td>
                  <td className="p-3">{BILL_STATUS[b.status] ?? b.status}</td>
                  <td className="p-3 text-right">{kes(Number(b.total))}</td>
                  <td className="p-3 text-right">{b.status === "void" ? "—" : kes(owed)}</td>
                  {canEnter && (
                    <td className="p-3">
                      {b.status === "open" && <ButtonForm action={voidBillAction} label="Void" hidden={{ id: b.id }} confirm={`Void ${b.number}? Its deliveries will show as not billed again.`} />}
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
