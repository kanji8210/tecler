import type { Metadata } from "next";
import { getDb, withTenant } from "@tecler/db";
import { listShifts } from "@tecler/module-pos/till";
import { ActionForm, Field } from "@/components/form-kit";
import { Card } from "@/components/ui/card";
import { fmtDateTime } from "@/lib/options";
import { requirePermission } from "@/lib/session";
import { cn, kes } from "@/lib/utils";
import { closeShiftAction } from "../actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Shifts" };

/** Every till shift: takings by method, cash expected against counted, and shortages. */
export default async function Shifts() {
  const shop = await requirePermission("pos.shift_close");
  const shifts = await withTenant(getDb(), shop.orgId, (tx) => listShifts(tx, { branchIds: shop.branches.map((b) => b.id) }));
  const open = shifts.filter((s) => s.status === "open");
  const closed = shifts.filter((s) => s.status === "closed");
  const short = closed.filter((s) => (s.cashVariance ?? 0) < 0).reduce((t, s) => t + (s.cashVariance ?? 0), 0);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <header>
        <h1 className="font-display text-3xl font-bold">Shifts and cash-up</h1>
        <p className="text-sm text-muted">Cashiers start a shift at the till with the float in the drawer and end it by counting the cash. {closed.length ? `Shortages in the last ${closed.length} closed shift${closed.length === 1 ? "" : "s"}: ${kes(Math.abs(short))}.` : ""}</p>
      </header>

      {open.length > 0 && (
        <Card className="flex flex-col gap-4">
          <h2 className="font-display text-lg font-semibold">Open now</h2>
          {open.map((s) => (
            <div key={s.id} className="flex flex-col gap-3 border-b border-line pb-4 last:border-0 last:pb-0">
              <p className="text-sm"><span className="font-semibold">{s.number}</span> · {s.cashierName ?? "Unknown"} · since {fmtDateTime(s.openedAt)} · {s.totals.salesCount} sales · cash expected {kes(s.expectedCash)}</p>
              <ActionForm action={closeShiftAction} submit="Close this shift" pendingLabel="Closing…">
                <input type="hidden" name="shiftId" value={s.id} />
                <Field label="Cash counted, KES" name="countedCash" type="number" min={0} step="0.01" required />
                <Field label="Note" name="note" placeholder="Closed by the manager because…" className="sm:col-span-2" />
              </ActionForm>
            </div>
          ))}
        </Card>
      )}

      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead className="border-b border-line text-muted">
            <tr>
              <th className="p-3">Shift</th><th className="p-3">Cashier</th><th className="p-3">Opened</th><th className="p-3">Closed</th>
              <th className="p-3 text-right">Net sales</th><th className="p-3 text-right">Cash</th><th className="p-3 text-right">M-Pesa</th><th className="p-3 text-right">Card</th>
              <th className="p-3 text-right">Expected</th><th className="p-3 text-right">Counted</th><th className="p-3 text-right">Short / over</th><th className="p-3" />
            </tr>
          </thead>
          <tbody>
            {shifts.length === 0 && <tr><td colSpan={12} className="p-6 text-center text-muted">No shifts yet. Cashiers start one when they open the till.</td></tr>}
            {shifts.map((s) => {
              const v = s.cashVariance;
              return (
                <tr key={s.id} className="border-b border-line last:border-0">
                  <td className="p-3 font-medium">{s.number}{s.status === "open" && <span className="ml-2 rounded-full bg-amber/20 px-2 text-xs">open</span>}</td>
                  <td className="p-3">{s.cashierName ?? "—"}</td>
                  <td className="p-3 whitespace-nowrap">{fmtDateTime(s.openedAt)}</td>
                  <td className="p-3 whitespace-nowrap">{s.closedAt ? fmtDateTime(s.closedAt) : "—"}</td>
                  <td className="p-3 text-right tabular-nums">{kes(s.totals.salesTotal - s.totals.refundsTotal)}</td>
                  <td className="p-3 text-right tabular-nums">{kes(s.totals.byMethod.cash ?? 0)}</td>
                  <td className="p-3 text-right tabular-nums">{kes(s.totals.byMethod.mpesa ?? 0)}</td>
                  <td className="p-3 text-right tabular-nums">{kes(s.totals.byMethod.card ?? 0)}</td>
                  <td className="p-3 text-right tabular-nums">{kes(s.expectedCash)}</td>
                  <td className="p-3 text-right tabular-nums">{s.countedCash == null ? "—" : kes(s.countedCash)}</td>
                  <td className={cn("p-3 text-right tabular-nums font-medium", v != null && v < 0 && "text-red-700")}>{v == null ? "—" : v === 0 ? "Exact" : `${v < 0 ? "Short " : "Over "}${kes(Math.abs(v))}`}</td>
                  <td className="p-3">{s.status === "closed" && <a target="_blank" className="text-teal underline" href={`/print/shift/${s.id}`}>Z-report</a>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
      <p className="text-xs text-muted">A shortage can be charged to the cashier under Stock, Staff charges, after they've explained it.</p>
    </div>
  );
}
