"use client";
import { useState } from "react";
import { Loader2, Printer, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import type { PrintSettings, ReceiptHead } from "@/lib/till-db";
import { kes } from "@/lib/utils";

/** What /api/till/shift sends back. Dates arrive as strings. */
export interface Shift {
  id: string;
  number: string;
  cashierName: string | null;
  status: "open" | "closed";
  openedAt: string;
  closedAt: string | null;
  openingFloat: number;
  totals: { salesCount: number; refundsCount: number; salesTotal: number; refundsTotal: number; byMethod: Record<string, number> };
  expectedCash: number;
  countedCash: number | null;
  cashVariance: number | null;
  note: string | null;
}

export async function fetchShift(): Promise<Shift | null | "unavailable"> {
  try {
    const res = await fetch("/api/till/shift", { cache: "no-store" });
    if (!res.ok) return "unavailable";
    return ((await res.json()) as { shift: Shift | null }).shift;
  } catch {
    return "unavailable";
  }
}

async function post(body: Record<string, unknown>): Promise<{ shift?: Shift; error?: string }> {
  try {
    const res = await fetch("/api/till/shift", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return (await res.json()) as { shift?: Shift; error?: string };
  } catch {
    return { error: "No connection. Try again when the till is online." };
  }
}

function Dialog({ title, onClose, children }: { title: string; onClose?: () => void; children: React.ReactNode }) {
  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-40 grid place-items-center bg-black/50 p-4">
      <div className="flex max-h-[90dvh] w-full max-w-sm flex-col gap-4 overflow-y-auto rounded-2xl bg-white p-5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-bold">{title}</h2>
          {onClose && <Button size="sm" variant="outline" onClick={onClose} aria-label="Close"><X size={16} /></Button>}
        </div>
        {children}
      </div>
    </div>
  );
}

/** Start of day: the cashier counts the float in the drawer. */
export function OpenShift({ deviceId, onOpened, onSkip }: { deviceId: string; onOpened: (s: Shift) => void; onSkip: () => void }) {
  const [float, setFloat] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await post({ action: "open", openingFloat: Number(float || 0), deviceId });
    setBusy(false);
    if (r.shift) onOpened(r.shift);
    else setError(r.error ?? "Could not start the shift.");
  }
  return (
    <Dialog title="Start your shift">
      <form onSubmit={submit} className="flex flex-col gap-4">
        <p className="text-sm text-muted">Count the cash in the drawer before the first sale. It's added to what you should have at the end of the shift.</p>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="float">Cash in the drawer (float), KES</Label>
          <Input id="float" type="number" inputMode="decimal" min={0} step="1" autoFocus value={float} onChange={(e) => setFloat(e.target.value)} placeholder="0" />
        </div>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <Button type="submit" size="lg" disabled={busy}>{busy ? <Loader2 className="animate-spin" size={18} /> : null}Start shift</Button>
        <button type="button" onClick={onSkip} className="text-sm text-muted underline">Sell without a shift for now</button>
      </form>
    </Dialog>
  );
}

/** End of shift: push queued sales, count the cash, then show the Z-report. */
export function CloseShift({ shift, flush, pending, onClosed, onClose }: { shift: Shift; flush: () => Promise<number>; pending: number; onClosed: (s: Shift) => void; onClose: () => void }) {
  const [counted, setCounted] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (counted === "") return setError("Enter the cash you counted.");
    setBusy(true);
    setError("");
    const left = await flush();
    if (left > 0) {
      setBusy(false);
      return setError(`${left} sale${left === 1 ? " hasn't" : "s haven't"} reached the server yet. Close the shift once the till is online.`);
    }
    const r = await post({ action: "close", shiftId: shift.id, countedCash: Number(counted), note });
    setBusy(false);
    if (r.shift) onClosed(r.shift);
    else setError(r.error ?? "Could not close the shift.");
  }
  return (
    <Dialog title={`End shift ${shift.number}`} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <p className="text-sm text-muted">Count all the cash in the drawer, float included. M-Pesa and card takings are on the report that follows.</p>
        {pending > 0 && <p className="rounded-lg bg-amber/20 p-2 text-sm">{pending} sale{pending === 1 ? " is" : "s are"} still waiting to sync. They'll be sent first.</p>}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="counted">Cash counted, KES</Label>
          <Input id="counted" type="number" inputMode="decimal" min={0} step="0.01" autoFocus value={counted} onChange={(e) => setCounted(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="note">Note (optional)</Label>
          <Input id="note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: KES 500 cash drop to the office" />
        </div>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <Button type="submit" size="lg" disabled={busy}>{busy ? <Loader2 className="animate-spin" size={18} /> : null}Close shift</Button>
      </form>
    </Dialog>
  );
}

const METHOD: [string, string][] = [["cash", "Cash"], ["mpesa", "M-Pesa"], ["card", "Card"], ["credit", "On account"]];
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-KE", { timeZone: "Africa/Nairobi", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");

/** The Z-report: what the shift took and how the cash count compares. Prints on the till's roll. */
export function ZReport({ shift, head, paper }: { shift: Shift; head: ReceiptHead | null; paper: PrintSettings["paper"] }) {
  const t = shift.totals;
  const Row = ({ l, r, bold }: { l: string; r: string; bold?: boolean }) => (
    <div className={`flex justify-between gap-2 ${bold ? "font-bold" : ""}`}><span>{l}</span><span className="text-right">{r}</span></div>
  );
  const v = shift.cashVariance;
  return (
    <div className="font-mono text-black" style={{ width: `${paper - 8}mm`, fontSize: paper === 58 ? "10px" : "12px", lineHeight: 1.35 }}>
      <p className="text-center font-bold">{head?.name ?? "Shift report"}</p>
      {head?.branch && <p className="text-center">{head.branch}</p>}
      <div className="my-1 border-t border-dashed border-black" />
      <p className="text-center font-bold">{shift.status === "closed" ? "Z-REPORT" : "X-REPORT (SHIFT STILL OPEN)"}</p>
      <Row l="Shift" r={shift.number} />
      <Row l="Cashier" r={shift.cashierName ?? "—"} />
      <Row l="Opened" r={when(shift.openedAt)} />
      <Row l="Closed" r={when(shift.closedAt)} />
      <div className="my-1 border-t border-dashed border-black" />
      <Row l={`Sales (${t.salesCount})`} r={t.salesTotal.toFixed(2)} />
      <Row l={`Refunds (${t.refundsCount})`} r={`-${t.refundsTotal.toFixed(2)}`} />
      <Row l="Net" r={(t.salesTotal - t.refundsTotal).toFixed(2)} bold />
      <div className="my-1 border-t border-dashed border-black" />
      {METHOD.map(([k, label]) => <Row key={k} l={label} r={(t.byMethod[k] ?? 0).toFixed(2)} />)}
      <div className="my-1 border-t border-dashed border-black" />
      <Row l="Float" r={shift.openingFloat.toFixed(2)} />
      <Row l="Cash expected" r={shift.expectedCash.toFixed(2)} bold />
      {shift.countedCash != null && <Row l="Cash counted" r={shift.countedCash.toFixed(2)} bold />}
      {v != null && <Row l={v < 0 ? "SHORT" : v > 0 ? "OVER" : "Difference"} r={Math.abs(v).toFixed(2)} bold />}
      {shift.note && <p className="mt-1">Note: {shift.note}</p>}
      <div className="mt-6 border-t border-black pt-1">Cashier signature</div>
      <div className="mt-6 border-t border-black pt-1">Supervisor signature</div>
    </div>
  );
}

export function ZReportDialog({ shift, onPrint, onClose }: { shift: Shift; onPrint: () => void; onClose: () => void }) {
  const v = shift.cashVariance ?? 0;
  return (
    <Dialog title={`Shift ${shift.number} closed`} onClose={onClose}>
      <dl className="grid grid-cols-2 gap-1 text-sm">
        <dt className="text-muted">Net sales</dt><dd className="text-right">{kes(shift.totals.salesTotal - shift.totals.refundsTotal)}</dd>
        {METHOD.map(([k, label]) => (
          <div key={k} className="contents"><dt className="text-muted">{label}</dt><dd className="text-right">{kes(shift.totals.byMethod[k] ?? 0)}</dd></div>
        ))}
        <dt className="text-muted">Cash expected</dt><dd className="text-right">{kes(shift.expectedCash)}</dd>
        <dt className="text-muted">Cash counted</dt><dd className="text-right">{kes(shift.countedCash ?? 0)}</dd>
        <dt className="font-semibold">{v < 0 ? "Short" : v > 0 ? "Over" : "Difference"}</dt>
        <dd className={`text-right font-semibold ${v < 0 ? "text-red-700" : ""}`}>{kes(Math.abs(v))}</dd>
      </dl>
      <Button onClick={onPrint}><Printer size={18} aria-hidden="true" />Print Z-report</Button>
      <Button variant="outline" onClick={onClose}>Done</Button>
    </Dialog>
  );
}
