import "server-only";
import type { TenantTx } from "@tecler/db";
import { listProducts, stockLevels } from "@tecler/module-inventory/server";
import type { ProductOption } from "@/components/lines-editor";

/** Products for a line editor, with stock on hand in the branch. */
export async function productOptions(tx: TenantTx, branchId: string): Promise<ProductOption[]> {
  const [rows, levels] = await Promise.all([listProducts(tx), stockLevels(tx, branchId)]);
  return rows.map((p) => ({
    id: p.id,
    name: p.name,
    unit: p.unit,
    cost: p.costPrice == null ? null : Number(p.costPrice),
    price: Number(p.unitPrice),
    onHand: levels.get(p.id) ?? 0,
  }));
}

/** Parse the JSON `lines` field a LinesEditor posts. */
export function readLines(form: FormData, name = "lines"): unknown[] {
  try {
    const v = JSON.parse(String(form.get(name) ?? "[]"));
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export const fmtDate = (d: Date | string | null | undefined) =>
  d ? new Date(d).toLocaleDateString("en-KE", { timeZone: "Africa/Nairobi", day: "numeric", month: "short", year: "numeric" }) : "—";

export const fmtDateTime = (d: Date | string | null | undefined) =>
  d ? new Date(d).toLocaleString("en-KE", { timeZone: "Africa/Nairobi", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
