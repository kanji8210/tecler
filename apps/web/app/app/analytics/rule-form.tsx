"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { saveRule, type RuleState } from "./actions";

export interface RuleDefaults { minQty: number | null; maxQty: number | null; leadTimeDays: number; supplier: string | null }

export function RuleForm({ productId, branchId, unit, rule }: { productId: string; branchId: string; unit: string; rule: RuleDefaults | null }) {
  const [state, action, pending] = useActionState<RuleState, FormData>(saveRule, {});
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <input type="hidden" name="productId" value={productId} />
      <input type="hidden" name="branchId" value={branchId} />
      <div className="flex flex-col gap-1.5"><Label htmlFor="minQty">Reorder when stock falls to ({unit})</Label><Input id="minQty" name="minQty" type="number" min="0" step="any" defaultValue={rule?.minQty ?? ""} placeholder="Min" /></div>
      <div className="flex flex-col gap-1.5"><Label htmlFor="maxQty">Order up to ({unit})</Label><Input id="maxQty" name="maxQty" type="number" min="0" step="any" defaultValue={rule?.maxQty ?? ""} placeholder="Max" /></div>
      <div className="flex flex-col gap-1.5"><Label htmlFor="leadTimeDays">Delivery takes (days)</Label><Input id="leadTimeDays" name="leadTimeDays" type="number" min="0" max="365" defaultValue={rule?.leadTimeDays ?? 7} /></div>
      <div className="flex flex-col gap-1.5"><Label htmlFor="supplier">Supplier</Label><Input id="supplier" name="supplier" defaultValue={rule?.supplier ?? ""} placeholder="e.g. Bidco distributor" /></div>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save rule"}</Button>
        <p className="text-xs text-muted">Leave min and max blank to let the forecast decide.</p>
      </div>
      {state.error && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{state.error}</p>}
      {state.ok && <p role="status" className="text-sm text-teal sm:col-span-2">Rule saved.</p>}
    </form>
  );
}
