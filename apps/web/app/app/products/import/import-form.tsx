"use client";
import { useActionState, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/input";
import { selectClass } from "@/components/form-kit";
import { kes } from "@/lib/utils";
import { reportFailedCall } from "@/lib/action-errors";
import { importAction, type ImportState } from "./actions";

export function ImportForm({ branches, branchId }: { branches: { id: string; name: string }[]; branchId: string }) {
  const [state, action, pending] = useActionState<ImportState, FormData>(reportFailedCall(importAction), {});
  const mode = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState("");
  const plan = state.plan;
  const ready = plan && plan.errors.length === 0 && plan.count > 0;

  return (
    <form action={action} className="flex flex-col gap-5">
      <input ref={mode} type="hidden" name="mode" defaultValue="check" />
      {/* The file is read here, so it stays chosen between Check and Import. */}
      <input type="hidden" name="text" value={text} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="file">CSV file</Label>
          <input
            id="file" type="file" accept=".csv,text/csv,text/plain" className="min-h-11 rounded-lg border border-line bg-white p-2 text-sm"
            onChange={async (e) => { const f = e.target.files?.[0]; setFileName(f?.name ?? ""); setText(f ? await f.text() : ""); }}
          />
          {fileName && <p className="text-xs text-muted">{fileName}</p>}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="branchId">Opening stock goes to</Label>
          <select id="branchId" name="branchId" defaultValue={branchId} className={selectClass}>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <Button type="submit" variant="outline" disabled={pending || !text} onClick={() => { if (mode.current) mode.current.value = "check"; }}>
          {pending ? "Reading…" : "Check the file"}
        </Button>
        {ready && (
          <Button type="submit" disabled={pending} onClick={() => { if (mode.current) mode.current.value = "import"; }}>
            Import {plan.count} product{plan.count === 1 ? "" : "s"}
          </Button>
        )}
      </div>

      {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
      {state.done && <p role="status" className="rounded-lg bg-teal/10 p-3 text-sm text-teal-deep">{state.done}</p>}

      {plan && (
        <div className="flex flex-col gap-3 text-sm">
          <p>{plan.count} product{plan.count === 1 ? "" : "s"} ready{plan.errors.length ? `, ${plan.errors.length} row${plan.errors.length === 1 ? "" : "s"} to fix first` : ""}. Columns found: {plan.columns.join(", ") || "none"}.</p>
          {plan.errors.length > 0 && (
            <ul className="flex flex-col gap-1 rounded-lg bg-red-50 p-3 text-red-800">
              {plan.errors.map((e) => <li key={e.line}>Line {e.line}: {e.message}</li>)}
            </ul>
          )}
          {plan.sample.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left">
                <thead className="border-b border-line text-muted"><tr><th className="p-2">Name</th><th className="p-2">Barcode</th><th className="p-2 text-right">Price</th><th className="p-2">Tax</th><th className="p-2">Section</th><th className="p-2 text-right">Stock</th></tr></thead>
                <tbody>
                  {plan.sample.map((r) => (
                    <tr key={r.line} className="border-b border-line"><td className="p-2">{r.name}</td><td className="p-2">{r.barcode ?? "—"}</td><td className="p-2 text-right">{kes(r.unitPrice)}</td><td className="p-2">{r.taxType}</td><td className="p-2">{r.section ?? "—"}</td><td className="p-2 text-right">{r.openingStock}</td></tr>
                  ))}
                </tbody>
              </table>
              {plan.count > plan.sample.length && <p className="mt-1 text-muted">And {plan.count - plan.sample.length} more.</p>}
            </div>
          )}
        </div>
      )}
    </form>
  );
}
