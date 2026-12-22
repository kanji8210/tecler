"use server";
import { revalidatePath } from "next/cache";
import { getDb, withTenant } from "@tecler/db";
import { importProducts, planImport, type ImportPlan, type ImportResult } from "@tecler/module-inventory/import";
import { audit } from "@tecler/module-settings/server";
import { productFailure } from "@/lib/product-errors";
import { can, requireShop } from "@/lib/session";

export interface ImportState {
  error?: string;
  plan?: Pick<ImportPlan, "errors" | "columns"> & { count: number; sample: ImportPlan["rows"] };
  done?: string;
}

/** "check" reads the file and reports; "import" writes it when nothing is wrong. */
export async function importAction(_: ImportState, form: FormData): Promise<ImportState> {
  const shop = await requireShop();
  if (!can(shop, "inventory.edit")) return { error: "You don't have permission to add products." };
  const file = form.get("file");
  const text = file instanceof File && file.size > 0 ? await file.text() : String(form.get("text") ?? "");
  if (!text.trim()) return { error: "Choose a CSV file first." };
  if (text.length > 5_000_000) return { error: "That file is too big. Split it into files of up to 5,000 products." };
  const plan = planImport(text);
  const summary = { errors: plan.errors.slice(0, 50), columns: plan.columns, count: plan.rows.length, sample: plan.rows.slice(0, 8) };
  if (form.get("mode") !== "import" || plan.errors.length > 0 || plan.rows.length === 0) return { plan: summary };
  const branchId = String(form.get("branchId") ?? shop.branchId);
  if (!shop.branches.some((b) => b.id === branchId)) return { error: "Choose a branch you work in." };

  let r: ImportResult;
  try {
    r = await withTenant(getDb(), shop.orgId, async (tx) => {
      const r = await importProducts(tx, shop.orgId, branchId, plan.rows, shop.userId);
      await audit(tx, { orgId: shop.orgId, userId: shop.userId, action: "product.imported", entity: "product", entityId: null, data: { ...r, branchId } });
      return r;
    });
  } catch (e) {
    return { error: productFailure(e, "importProducts").error, plan: summary };
  }
  revalidatePath("/app/products");
  revalidatePath("/app/stock");
  return {
    done: `${r.created} product${r.created === 1 ? "" : "s"} added and ${r.updated} updated${r.sectionsCreated ? `, ${r.sectionsCreated} new section${r.sectionsCreated === 1 ? "" : "s"}` : ""}. Opening stock was recorded for ${r.stockAdded}.`,
  };
}
