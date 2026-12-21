"use client";
import { Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { kes } from "@/lib/utils";
import { selectClass } from "./form-kit";

export interface ProductOption { id: string; name: string; unit: string; cost: number | null; price: number; onHand?: number }
export interface Line { productId: string; quantity: string; unitCost: string }

/**
 * Product lines for purchase orders, deliveries, returns and write-offs. Posts them as JSON in a
 * hidden `lines` field so the server action parses them with the module's zod schema.
 */
export function LinesEditor({ products, withCost = true, costLabel = "Unit cost", initial, name = "lines", selling = false }: {
  products: ProductOption[];
  withCost?: boolean;
  costLabel?: string;
  initial?: Line[];
  name?: string;
  /** Price lines at the selling price and post `unitPrice` (only when changed) instead of `unitCost`. */
  selling?: boolean;
}) {
  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const [lines, setLines] = useState<Line[]>(initial?.length ? initial : [{ productId: "", quantity: "1", unitCost: "" }]);
  const set = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const fallback = (id: string) => (selling ? byId.get(id)?.price : byId.get(id)?.cost) ?? null;
  const total = lines.reduce((s, l) => s + Number(l.quantity || 0) * Number(l.unitCost || fallback(l.productId) || 0), 0);
  const payload = lines
    .filter((l) => l.productId)
    .map((l) =>
      selling
        ? { productId: l.productId, quantity: Number(l.quantity), ...(l.unitCost === "" ? {} : { unitPrice: Number(l.unitCost) }) }
        : { productId: l.productId, quantity: Number(l.quantity), ...(withCost ? { unitCost: l.unitCost === "" ? (byId.get(l.productId)?.cost ?? 0) : Number(l.unitCost) } : {}) },
    );

  return (
    <div className="col-span-full flex flex-col gap-2">
      <input type="hidden" name={name} value={JSON.stringify(payload)} />
      <div className="hidden grid-cols-[1fr_8rem_9rem_2.75rem] gap-2 text-sm font-medium sm:grid">
        <Label>Product</Label><Label>Quantity</Label>{withCost ? <Label>{costLabel}</Label> : <span />}<span />
      </div>
      {lines.map((l, i) => {
        const p = byId.get(l.productId);
        return (
          <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_8rem_9rem_2.75rem]">
            <select aria-label="Product" className={`${selectClass} col-span-2 sm:col-span-1`} value={l.productId} onChange={(e) => set(i, { productId: e.target.value, unitCost: "" })}>
              <option value="">Choose a product</option>
              {products.map((o) => <option key={o.id} value={o.id}>{o.name}{o.onHand != null ? ` · ${o.onHand} in stock` : ""}</option>)}
            </select>
            <Input aria-label="Quantity" type="number" step="0.001" value={l.quantity} onChange={(e) => set(i, { quantity: e.target.value })} />
            {withCost ? (
              <Input aria-label={costLabel} type="number" step="0.01" min="0" placeholder={fallback(l.productId) != null ? String(fallback(l.productId)) : "0.00"} value={l.unitCost} onChange={(e) => set(i, { unitCost: e.target.value })} />
            ) : <span />}
            <Button type="button" variant="ghost" size="sm" aria-label="Remove line" onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((_, j) => j !== i) : ls))}><Trash2 size={16} /></Button>
          </div>
        );
      })}
      <div className="flex items-center justify-between">
        <Button type="button" variant="outline" size="sm" onClick={() => setLines((ls) => [...ls, { productId: "", quantity: "1", unitCost: "" }])}><Plus size={16} /> Add product</Button>
        {withCost && <p className="text-sm">Total <span className="font-semibold">{kes(total)}</span></p>}
      </div>
    </div>
  );
}
