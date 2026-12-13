import Link from "next/link";
import { getDb, withTenant } from "@tecler/db";
import { listStaffCharges } from "@tecler/module-inventory/server";
import { Card } from "@/components/ui/card";
import { ActionForm } from "@/components/form-kit";
import { fmtDate } from "@/lib/options";
import { CHARGE_STATUS } from "@/lib/labels";
import { kes } from "@/lib/utils";
import { requirePermission } from "@/lib/session";
import { chargeAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function Charges() {
  const shop = await requirePermission("inventory.charge_staff");
  const rows = await withTenant(getDb(), shop.orgId, (tx) => listStaffCharges(tx));
  const open = rows.filter((r) => r.status === "open");
  const byPerson = new Map<string, number>();
  for (const r of open) byPerson.set(r.userName ?? r.userId, (byPerson.get(r.userName ?? r.userId) ?? 0) + Number(r.amount));

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="font-display text-3xl font-bold">Staff charges</h1>
        <p className="text-sm text-muted">Breakages and losses charged to staff. Record their explanation, then mark each charge deducted, paid or waived.</p>
      </header>
      {byPerson.size > 0 && (
        <Card>
          <h2 className="font-display text-lg font-bold">Open balances</h2>
          <div className="mt-3 flex flex-wrap gap-3">
            {[...byPerson].map(([name, amt]) => <div key={name} className="rounded-xl border border-line px-4 py-3"><p className="text-xs text-muted">{name}</p><p className="font-semibold">{kes(amt)}</p></div>)}
          </div>
        </Card>
      )}
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead className="border-b border-line text-muted"><tr><th className="p-3">Date</th><th className="p-3">Staff</th><th className="p-3">What for</th><th className="p-3 text-right">Amount</th><th className="p-3">Status</th><th className="p-3">Their explanation and settlement</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-muted">No charges. Charge a breakage from Spoilage & adjustments.</td></tr>}
            {rows.map((c) => (
              <tr key={c.id} className="border-b border-line last:border-0 align-top">
                <td className="p-3">{fmtDate(c.createdAt)}</td>
                <td className="p-3 font-medium">{c.userName}</td>
                <td className="p-3">{c.reason} <Link className="text-teal underline" target="_blank" href={`/print/staff-charge/${c.id}`}>Print</Link></td>
                <td className="p-3 text-right">{kes(Number(c.amount))}</td>
                <td className="p-3">{CHARGE_STATUS[c.status]}{c.settledAt ? ` · ${fmtDate(c.settledAt)}` : ""}</td>
                <td className="p-3">
                  {c.status === "open" ? (
                    <ActionForm action={chargeAction} submit="Save" resetOnOk={false} className="gap-2 sm:grid-cols-[1fr_10rem] lg:grid-cols-[1fr_10rem_6rem]">
                      <input type="hidden" name="id" value={c.id} />
                      <input name="staffResponse" aria-label="Their explanation" defaultValue={c.staffResponse ?? ""} placeholder="Their explanation" className="min-h-9 rounded-lg border border-line px-2 text-sm" />
                      <select name="status" aria-label="Settle" defaultValue="" className="min-h-9 rounded-lg border border-line px-2 text-sm">
                        <option value="">Keep open</option><option value="deducted">Deduct from pay</option><option value="paid">Paid in cash</option><option value="waived">Waive</option>
                      </select>
                    </ActionForm>
                  ) : <span className="text-muted">{c.staffResponse ?? "—"}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
