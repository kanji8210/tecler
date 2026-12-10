"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { saveReorderRuleAction } from "../actions";

interface Rule { minQty: number | null; maxQty: number | null; leadTimeDays: number; coverDays: number; supplier: string | null }

export function RuleForm({ productId, branchId, rule }: { productId: string; branchId: string; rule: Rule | null }) {
  const [state, action, pending] = useActionState(saveReorderRuleAction, {});
  return (
    <form action={action} className="grid items-end gap-4 border-t border-line pt-4 sm:grid-cols-3 lg:grid-cols-6">
      <input type="hidden" name="productId" value={productId} />
      <input type="hidden" name="branchId" value={branchId} />
      <div className="flex flex-col gap-1.5"><Label htmlFor="minQty">Minimum</Label><Input id="minQty" name="minQty" type="number" min={0} step="any" placeholder="Auto" defaultValue={rule?.minQty ?? ""} /></div>
      <div className="flex flex-col gap-1.5"><Label htmlFor="maxQty">Maximum</Label><Input id="maxQty" name="maxQty" type="number" min={0} step="any" placeholder="Auto" defaultValue={rule?.maxQty ?? ""} /></div>
      <div className="flex flex-col gap-1.5"><Label htmlFor="leadTimeDays">Lead time (days)</Label><Input id="leadTimeDays" name="leadTimeDays" type="number" min={0} max={180} required defaultValue={rule?.leadTimeDays ?? 3} /></div>
      <div className="flex flex-col gap-1.5"><Label htmlFor="coverDays">Order covers (days)</Label><Input id="coverDays" name="coverDays" type="number" min={1} max={365} required defaultValue={rule?.coverDays ?? 14} /></div>
      <div className="flex flex-col gap-1.5"><Label htmlFor="supplier">Supplier</Label><Input id="supplier" name="supplier" maxLength={120} defaultValue={rule?.supplier ?? ""} /></div>
      <Button type="submit" disabled={pending}>{pending ? "Saving..." : "Save rule"}</Button>
      <p role="status" aria-live="polite" className="text-sm sm:col-span-3 lg:col-span-6">
        {state.error && <span className="text-red-700">{state.error}</span>}
        {state.ok && <span className="text-emerald-700">{state.ok}</span>}
      </p>
    </form>
  );
}
