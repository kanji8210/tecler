"use server";
import { revalidatePath } from "next/cache";
import { getDb, withTenant } from "@tecler/db";
import { reorderRuleInput } from "@tecler/module-analytics";
import { saveReorderRule } from "@tecler/module-analytics/server";
import { PLAN_ORDER } from "@tecler/platform";
import { can, requireShop } from "@/lib/session";

export interface RuleState { error?: string; ok?: boolean }

export async function saveRule(_: RuleState, form: FormData): Promise<RuleState> {
  const shop = await requireShop();
  if (!can(shop, "analytics.reorder")) return { error: "You don't have permission to change reorder rules." };
  if (PLAN_ORDER.indexOf(shop.plan) < PLAN_ORDER.indexOf("biashara")) return { error: "Reorder rules come with the Biashara plan." };

  const parsed = reorderRuleInput.safeParse({
    productId: form.get("productId"),
    branchId: form.get("branchId"),
    minQty: form.get("minQty") || null,
    maxQty: form.get("maxQty") || null,
    leadTimeDays: form.get("leadTimeDays") || 7,
    supplier: form.get("supplier") || null,
  });
  if (!parsed.success) return { error: parsed.error.issues.map((i) => i.message).join(", ") };
  if (!shop.branches.some((b) => b.id === parsed.data.branchId)) return { error: "You don't work in that branch." };

  try {
    await withTenant(getDb(), shop.orgId, (tx) => saveReorderRule(tx, shop.orgId, shop.userId, parsed.data));
  } catch {
    return { error: "Could not save the rule." };
  }
  revalidatePath("/app/analytics", "layout");
  return { ok: true };
}
