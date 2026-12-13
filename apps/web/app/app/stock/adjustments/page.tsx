import Link from "next/link";
import { getDb, withTenant } from "@tecler/db";
import { ADJUSTMENT_REASONS, type AdjustmentReason } from "@tecler/module-inventory";
import { listAdjustments, lossSummary } from "@tecler/module-inventory/server";
import { listStaff } from "@tecler/module-settings/server";
import { Card } from "@/components/ui/card";
import { ActionForm, Field, SelectField } from "@/components/form-kit";
import { LinesEditor } from "@/components/lines-editor";
import { fmtDateTime, productOptions } from "@/lib/options";
import { kes } from "@/lib/utils";
import { can, requirePermission } from "@/lib/session";
import { adjustmentAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function Adjustments() {
  const shop = await requirePermission("inventory.write_off");
  const canAdjust = can(shop, "inventory.adjust");
  const canCharge = can(shop, "inventory.charge_staff");
  const showCost = can(shop, "inventory.view_cost");
  const { rows, prods, people, losses } = await withTenant(getDb(), shop.orgId, async (tx) => ({
    rows: await listAdjustments(tx),
    prods: await productOptions(tx, shop.branchId),
    people: canCharge ? await listStaff(tx, shop.orgId) : [],
    losses: await lossSummary(tx, 30),
  }));
  const reasons = (Object.entries(ADJUSTMENT_REASONS) as [AdjustmentReason, (typeof ADJUSTMENT_REASONS)[AdjustmentReason]][])
    .filter(([, r]) => canAdjust || r.sign < 0)
    .map(([value, r]) => ({ value, label: r.label }));
  const lossTotal = losses.reduce((s, l) => s + l.value, 0);

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="font-display text-3xl font-bold">Spoilage & adjustments</h1>
        <p className="text-sm text-muted">Write off stock that went bad, broke, expired or went missing. Each one gets a number and a printable write-off note.</p>
      </header>

      {showCost && (
        <Card>
          <h2 className="font-display text-lg font-bold">Losses, last 30 days</h2>
          {losses.length === 0 ? <p className="mt-2 text-sm text-muted">No losses recorded.</p> : (
            <div className="mt-3 flex flex-wrap gap-3">
              <div className="rounded-xl bg-mist px-4 py-3"><p className="text-xs text-muted">Total at cost</p><p className="font-display text-xl font-bold">{kes(lossTotal)}</p></div>
              {losses.map((l) => (
                <div key={l.reason} className="rounded-xl border border-line px-4 py-3"><p className="text-xs text-muted">{ADJUSTMENT_REASONS[l.reason as AdjustmentReason].label} · {l.count}</p><p className="font-semibold">{kes(l.value)}</p></div>
              ))}
            </div>
          )}
        </Card>
      )}

      <Card>
        <h2 className="mb-4 font-display text-lg font-bold">Record a write-off</h2>
        <ActionForm action={adjustmentAction} submit="Save write-off">
          <SelectField label="Reason" name="reason" options={reasons} />
          <SelectField label="Branch" name="branchId" defaultValue={shop.branchId} options={shop.branches.map((b) => ({ value: b.id, label: b.name }))} />
          <Field label="What happened" name="note" className="sm:col-span-2" placeholder="e.g. Crate of eggs dropped while shelving" />
          <LinesEditor products={prods} withCost={false} />
          {canCharge && (
            <fieldset className="col-span-full grid gap-4 rounded-xl border border-line p-4 sm:grid-cols-3">
              <legend className="px-1 text-sm font-semibold">Charge to a staff member (breakages, losses)</legend>
              <SelectField label="Staff member" name="chargeUserId" placeholder="Don't charge anyone" options={people.filter((p) => p.active !== false).map((p) => ({ value: p.userId, label: p.name }))} />
              <SelectField label="Charge at" name="chargeBasis" options={[{ value: "cost", label: "Cost price" }, { value: "price", label: "Selling price" }, { value: "amount", label: "A set amount" }]} />
              <Field label="Set amount (KES)" name="chargeAmount" type="number" step="0.01" min="0" />
              <p className="col-span-full text-xs text-muted">The charge stays open until you record their side and settle it. Kenyan law only allows a pay deduction for loss caused by wilful default after the person has had a chance to explain, and all deductions together can't exceed two-thirds of their pay.</p>
            </fieldset>
          )}
        </ActionForm>
      </Card>

      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b border-line text-muted"><tr><th className="p-3">Number</th><th className="p-3">When</th><th className="p-3">Reason</th><th className="p-3">Note</th><th className="p-3">By</th>{showCost && <th className="p-3 text-right">Value at cost</th>}</tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-muted">Nothing written off yet.</td></tr>}
            {rows.map((a) => (
              <tr key={a.id} className="border-b border-line last:border-0">
                <td className="p-3 font-medium"><Link className="text-teal underline" target="_blank" href={`/print/stock-adjustment/${a.id}`}>{a.number}</Link></td>
                <td className="p-3">{fmtDateTime(a.createdAt)}</td>
                <td className="p-3">{ADJUSTMENT_REASONS[a.reason].label}</td>
                <td className="p-3">{a.note ?? "—"}</td>
                <td className="p-3">{a.createdByName ?? "—"}</td>
                {showCost && <td className="p-3 text-right">{kes(Number(a.totalCost))}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
