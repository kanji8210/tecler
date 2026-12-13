import Link from "next/link";
import { getDb, withTenant } from "@tecler/db";
import { RETURN_REASONS } from "@tecler/module-procurement";
import { listSupplierReturns, listSuppliers } from "@tecler/module-procurement/server";
import { Card } from "@/components/ui/card";
import { ActionForm, Field, SelectField } from "@/components/form-kit";
import { LinesEditor } from "@/components/lines-editor";
import { fmtDate, productOptions } from "@/lib/options";
import { RETURN_STATUS } from "@/lib/labels";
import { kes } from "@/lib/utils";
import { can, requirePermission } from "@/lib/session";
import { settleReturnAction, supplierReturnAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function Returns() {
  const shop = await requirePermission("procurement.view");
  const { rows, sups, prods } = await withTenant(getDb(), shop.orgId, async (tx) => ({
    rows: await listSupplierReturns(tx),
    sups: await listSuppliers(tx),
    prods: (await productOptions(tx, shop.branchId)).filter((p) => (p.onHand ?? 0) > 0),
  }));
  const canSettle = can(shop, "procurement.suppliers");
  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="font-display text-3xl font-bold">Returns to supplier</h1>
        <p className="text-sm text-muted">Send back damaged, expired or wrong goods. Stock goes down now; the return stays open until the supplier credits or replaces it.</p>
      </header>
      {can(shop, "procurement.return") && (
        <Card>
          <h2 className="mb-4 font-display text-lg font-bold">New return</h2>
          <ActionForm action={supplierReturnAction} submit="Save return">
            <SelectField label="Supplier" name="supplierId" required placeholder="Choose" options={sups.map((s) => ({ value: s.id, label: s.name }))} />
            <SelectField label="Reason" name="reason" options={Object.entries(RETURN_REASONS).map(([value, label]) => ({ value, label }))} />
            <SelectField label="From branch" name="branchId" defaultValue={shop.branchId} options={shop.branches.map((b) => ({ value: b.id, label: b.name }))} />
            <Field label="Note" name="note" />
            <LinesEditor products={prods} costLabel="Credit per unit" />
          </ActionForm>
        </Card>
      )}
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b border-line text-muted"><tr><th className="p-3">Return</th><th className="p-3">Date</th><th className="p-3">Supplier</th><th className="p-3">Reason</th><th className="p-3">Status</th><th className="p-3 text-right">Value</th>{canSettle && <th className="p-3" />}</tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-muted">No returns yet.</td></tr>}
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-line last:border-0 align-top">
                <td className="p-3 font-medium"><Link className="text-teal underline" target="_blank" href={`/print/supplier-return/${r.id}`}>{r.number}</Link></td>
                <td className="p-3">{fmtDate(r.createdAt)}</td>
                <td className="p-3">{r.supplierName}</td>
                <td className="p-3">{RETURN_REASONS[r.reason as keyof typeof RETURN_REASONS] ?? r.reason}</td>
                <td className="p-3">{RETURN_STATUS[r.status]}{r.supplierCreditRef ? ` · ${r.supplierCreditRef}` : ""}</td>
                <td className="p-3 text-right">{kes(Number(r.total))}</td>
                {canSettle && (
                  <td className="p-3">
                    {r.status === "awaiting_credit" && (
                      <ActionForm action={settleReturnAction} submit="Close" className="grid-cols-1 gap-2 sm:grid-cols-1 lg:grid-cols-3">
                        <input type="hidden" name="id" value={r.id} />
                        <select name="outcome" aria-label="Outcome" className="min-h-9 rounded-lg border border-line px-2 text-sm"><option value="credited">Credited</option><option value="replaced">Replaced</option></select>
                        <input name="ref" aria-label="Supplier credit note no." placeholder="Credit note no." className="min-h-9 rounded-lg border border-line px-2 text-sm" />
                      </ActionForm>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
