"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { addProduct, type FormState } from "./actions";

const TAX_OPTIONS = [
  ["B", "B · VAT 16%"],
  ["E", "E · VAT 8%"],
  ["A", "A · Exempt"],
  ["C", "C · Zero rated"],
  ["D", "D · Non-VAT"],
];

export function ProductForm({ sections }: { sections: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(addProduct, {});
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <div className="flex flex-col gap-1.5 sm:col-span-2"><Label htmlFor="name">Product name</Label><Input id="name" name="name" required /></div>
      <div className="flex flex-col gap-1.5"><Label htmlFor="barcode">Barcode</Label><Input id="barcode" name="barcode" inputMode="numeric" placeholder="Scan or type" /></div>
      <div className="flex flex-col gap-1.5"><Label htmlFor="unitPrice">Selling price (KES, incl. VAT)</Label><Input id="unitPrice" name="unitPrice" type="number" step="0.01" min="0" required /></div>
      <div className="flex flex-col gap-1.5"><Label htmlFor="costPrice">Cost price (KES)</Label><Input id="costPrice" name="costPrice" type="number" step="0.01" min="0" /></div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="taxType">KRA tax type</Label>
        <select id="taxType" name="taxType" defaultValue="B" className="min-h-11 rounded-lg border border-line bg-white px-3 text-sm">
          {TAX_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="sectionId">Section</Label>
        <select id="sectionId" name="sectionId" defaultValue="" className="min-h-11 rounded-lg border border-line bg-white px-3 text-sm">
          <option value="">No section</option>
          {sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </div>
      <div className="flex flex-col gap-1.5"><Label htmlFor="unit">Unit</Label><Input id="unit" name="unit" defaultValue="pc" /></div>
      <div className="flex flex-col gap-1.5"><Label htmlFor="openingStock">Opening stock</Label><Input id="openingStock" name="openingStock" type="number" step="0.001" min="0" defaultValue="0" /></div>
      <div className="flex flex-col gap-1.5"><Label htmlFor="reorderLevel">Alert me below</Label><Input id="reorderLevel" name="reorderLevel" type="number" step="1" min="0" placeholder="e.g. 5" /></div>
      <div className="flex items-end"><Button type="submit" disabled={pending} className="w-full">{pending ? "Saving…" : "Add product"}</Button></div>
      {state.error && <p role="alert" className="text-sm text-red-700 sm:col-span-3">{state.error}</p>}
      {state.ok && <p role="status" className="text-sm text-teal sm:col-span-3">Product added.</p>}
    </form>
  );
}
