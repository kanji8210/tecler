"use server";
import { revalidatePath } from "next/cache";
import { getDb, withTenant } from "@tecler/db";
import { hasFeature, reorderRuleInput } from "@tecler/module-analytics";
import { refreshForecasts, saveReorderRule } from "@tecler/module-analytics/server";
import { audit } from "@tecler/module-settings/server";
import { requirePermission } from "@/lib/session";

export interface ActionState { error?: string; ok?: string }

export async function refreshForecastsAction(form: FormData): Promise<void> {
  const shop = await requirePermission("analytics.refresh");
  if (!hasFeature(shop.plan, "forecasts")) return;
  const branchId = String(form.get("branchId") ?? "");
  if (!shop.branches.some((b) => b.id === branchId)) return;
  await withTenant(getDb(), shop.orgId, async (tx) => {
    const r = await refreshForecasts(tx, shop.orgId, branchId);
    await audit(tx, { orgId: shop.orgId, userId: shop.userId, action: "forecasts.refreshed", entity: "branch", entityId: branchId, data: { forecasts: r.forecasts } });
  });
  revalidatePath("/app/analytics", "layout");
}

export async function saveReorderRuleAction(_: ActionState, form: FormData): Promise<ActionState> {
  const shop = await requirePermission("analytics.rules");
  const parsed = reorderRuleInput.safeParse({
    productId: form.get("productId"),
    branchId: form.get("branchId"),
    minQty: form.get("minQty"),
    maxQty: form.get("maxQty"),
    leadTimeDays: form.get("leadTimeDays"),
    coverDays: form.get("coverDays"),
    supplier: form.get("supplier"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  if (!shop.branches.some((b) => b.id === parsed.data.branchId)) return { error: "You don't work in that branch." };
  await withTenant(getDb(), shop.orgId, async (tx) => {
    const saved = await saveReorderRule(tx, shop.orgId, shop.userId, parsed.data);
    await audit(tx, { orgId: shop.orgId, userId: shop.userId, action: "reorder_rule.saved", entity: "product", entityId: parsed.data.productId, data: { ...saved, updatedAt: undefined } });
  });
  revalidatePath("/app/analytics", "layout");
  return { ok: "Reorder rule saved." };
}
