"use server";
import { revalidatePath } from "next/cache";
import { getDb, withTenant } from "@tecler/db";
import { audit } from "@tecler/module-settings/server";
import type { ActionState } from "@/components/form-kit";
import { cleanCode, redeemCoupon } from "@/lib/coupons";
import { requirePermission } from "@/lib/session";

export async function redeemCouponAction(_: ActionState, form: FormData): Promise<ActionState> {
  const shop = await requirePermission("settings.billing");
  const code = String(form.get("code") ?? "").slice(0, 60);
  const problem = await redeemCoupon(shop.orgId, code, shop.billing);
  if (problem) return { error: problem };
  await withTenant(getDb(), shop.orgId, (tx) => audit(tx, { orgId: shop.orgId, userId: shop.userId, action: "coupon.used", entity: "coupon", entityId: cleanCode(code), data: null }));
  revalidatePath("/app/settings/plan");
  return { ok: "Your discount is on." };
}
