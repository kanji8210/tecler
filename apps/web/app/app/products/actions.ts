"use server";
import { revalidatePath } from "next/cache";
import { getDb, withTenant } from "@tecler/db";
import { assignSection, createProduct, recordMovement } from "@tecler/module-inventory/server";
import { audit } from "@tecler/module-settings/server";
import { openingStock, productInput } from "@tecler/module-inventory";
import type { ProductField } from "@tecler/module-inventory/errors";
import { productFailure } from "@/lib/product-errors";
import { can, requireShop } from "@/lib/session";

export interface FormState {
  error?: string;
  /** The same reasons, by the field each one is about. */
  fields?: Partial<Record<ProductField, string>>;
  ok?: boolean;
  message?: string;
}

export async function addProduct(_: FormState, form: FormData): Promise<FormState> {
  const shop = await requireShop();
  if (!can(shop, "inventory.edit")) return { error: "You don't have permission to add products." };

  const text = (k: string) => String(form.get(k) ?? "").trim();
  const parsed = productInput.extend({ openingStock }).safeParse({
    name: text("name"),
    barcode: text("barcode") || null,
    taxType: text("taxType"),
    unit: text("unit") || "pc",
    // An empty price must not turn into a free product.
    unitPrice: text("unitPrice") || undefined,
    costPrice: text("costPrice") || null,
    reorderLevel: text("reorderLevel") || null,
    sectionId: text("sectionId") || null,
    openingStock: text("openingStock") || 0,
  });
  if (!parsed.success) {
    const fields: FormState["fields"] = {};
    for (const i of parsed.error.issues) fields[i.path[0] as ProductField] ??= i.message;
    return { error: Object.values(fields).join(" "), fields };
  }
  const { openingStock: opening, ...product } = parsed.data;
  if (opening > 0 && !shop.branchId) {
    const error = "You aren't assigned to a branch, so opening stock can't be recorded. Set it to 0, or ask the owner to give you a branch.";
    return { error, fields: { openingStock: error } };
  }

  try {
    await withTenant(getDb(), shop.orgId, async (tx) => {
      const p = await createProduct(tx, shop.orgId, product);
      if (opening > 0) {
        await recordMovement(tx, { orgId: shop.orgId, branchId: shop.branchId, productId: p.id, kind: "opening", quantity: opening, createdBy: shop.userId });
      }
    });
  } catch (e) {
    return productFailure(e, "addProduct");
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
    return { error: productFailure(e, "moveToSection").error };
  }
}
