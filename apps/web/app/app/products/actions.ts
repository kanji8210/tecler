"use server";
import { revalidatePath } from "next/cache";
import { getDb, withTenant } from "@tecler/db";
import { createProduct, recordMovement } from "@tecler/module-inventory/server";
import { productInput } from "@tecler/module-inventory";
import { registry } from "@/lib/modules";
import { requireShop } from "@/lib/session";

export interface FormState { error?: string; ok?: boolean }

export async function addProduct(_: FormState, form: FormData): Promise<FormState> {
  const shop = await requireShop();
  if (!registry.can(shop.plan, shop.enabledModules, shop.role, "inventory.edit")) return { error: "You don't have permission to add products." };

  const parsed = productInput.safeParse({
    name: form.get("name"),
    barcode: form.get("barcode") || null,
    taxType: form.get("taxType"),
    unit: form.get("unit") || "pc",
    unitPrice: form.get("unitPrice"),
    costPrice: form.get("costPrice") || null,
  });
  if (!parsed.success) return { error: parsed.error.issues.map((i) => i.message).join(", ") };
  const opening = Number(form.get("openingStock") || 0);

  try {
    await withTenant(getDb(), shop.orgId, async (tx) => {
      const p = await createProduct(tx, shop.orgId, parsed.data);
      if (opening > 0) {
        await recordMovement(tx, { orgId: shop.orgId, branchId: shop.branchId, productId: p.id, kind: "opening", quantity: opening, createdBy: shop.userId });
      }
    });
  } catch (e) {
    const msg = e instanceof Error && e.message.includes("products_org_barcode_uq") ? "A product with that barcode already exists." : "Could not save the product.";
    return { error: msg };
  }
  revalidatePath("/app/products");
  return { ok: true };
}
