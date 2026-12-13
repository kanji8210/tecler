"use server";
import { revalidatePath } from "next/cache";
import { getDb, withTenant } from "@tecler/db";
import { assignSection, createProduct, recordMovement } from "@tecler/module-inventory/server";
import { audit } from "@tecler/module-settings/server";
import { productInput } from "@tecler/module-inventory";
import { can, requireShop } from "@/lib/session";

export interface FormState { error?: string; ok?: boolean; message?: string }

export async function addProduct(_: FormState, form: FormData): Promise<FormState> {
  const shop = await requireShop();
  if (!can(shop, "inventory.edit")) return { error: "You don't have permission to add products." };

  const parsed = productInput.safeParse({
    name: form.get("name"),
    barcode: form.get("barcode") || null,
    taxType: form.get("taxType"),
    unit: form.get("unit") || "pc",
    unitPrice: form.get("unitPrice"),
    costPrice: form.get("costPrice") || null,
    reorderLevel: form.get("reorderLevel") || null,
    sectionId: form.get("sectionId") || null,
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
    const msg = e instanceof Error && e.message.includes("products_org_barcode_uq")
      ? "A product with that barcode already exists."
      : e instanceof Error && e.message.includes("section") ? e.message : "Could not save the product.";
    return { error: msg };
  }
  revalidatePath("/app/products");
  return { ok: true };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Move the ticked products into one section, or out of any section. */
export async function moveToSectionAction(_: FormState, form: FormData): Promise<FormState> {
  const shop = await requireShop();
  if (!can(shop, "inventory.edit")) return { error: "You don't have permission to change products." };
  const ids = form.getAll("ids").map(String).filter((v) => UUID.test(v));
  if (!ids.length) return { error: "Tick the products to move first." };
  const target = String(form.get("targetSection") ?? "");
  if (target !== "none" && !UUID.test(target)) return { error: "Choose a section." };
  const sectionId = target === "none" ? null : target;
  try {
    const moved = await withTenant(getDb(), shop.orgId, async (tx) => {
      const n = await assignSection(tx, ids, sectionId);
      await audit(tx, { orgId: shop.orgId, userId: shop.userId, action: "product.section_changed", entity: "product", entityId: null, data: { productIds: ids, sectionId } });
      return n;
    });
    revalidatePath("/app/products");
    revalidatePath("/app/products/sections");
    return { ok: true, message: `${moved} product${moved === 1 ? "" : "s"} moved.` };
  } catch (e) {
    return { error: e instanceof Error && e.message.includes("section") ? e.message : "Could not move the products." };
  }
}
