"use server";
import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import { getDb, withTenant } from "@tecler/db";
import { CHARGE_STATUSES, type ChargeStatus } from "@tecler/module-inventory";
import { createAdjustment, updateStaffCharge } from "@tecler/module-inventory/server";
import { audit } from "@tecler/module-settings/server";
import type { ActionState } from "@/components/form-kit";
import { readLines } from "@/lib/options";
import { can, requirePermission } from "@/lib/session";

export async function adjustmentAction(_: ActionState, form: FormData): Promise<ActionState> {
  const shop = await requirePermission("inventory.write_off");
  const reason = String(form.get("reason"));
  if ((reason === "found" || reason === "count_correction") && !can(shop, "inventory.adjust")) {
    return { error: "Only a manager can add stock back or correct counts. Use a stock take." };
  }
  const chargeUser = String(form.get("chargeUserId") || "");
  if (chargeUser && !can(shop, "inventory.charge_staff")) return { error: "Only a manager can charge a loss to staff." };
  const basis = String(form.get("chargeBasis") || "cost") as "cost" | "price" | "amount";
  try {
    const r = await withTenant(getDb(), shop.orgId, async (tx) => {
      const res = await createAdjustment(tx, shop.orgId, {
        branchId: String(form.get("branchId") || shop.branchId),
        reason: reason as never,
        note: (form.get("note") as string) || null,
        lines: readLines(form) as never,
        chargeTo: chargeUser ? { userId: chargeUser, basis, amount: form.get("chargeAmount") ? Number(form.get("chargeAmount")) : null } : null,
      }, shop.userId);
      await audit(tx, { orgId: shop.orgId, userId: shop.userId, action: "stock.adjusted", entity: "stock_adjustment", entityId: res.id, data: { number: res.number, reason, totalCost: res.totalCost, chargedTo: chargeUser || null } });
      return res;
    });
    revalidatePath("/app/stock/adjustments");
    revalidatePath("/app/stock/charges");
    return { ok: `${r.number} saved${r.chargeId ? " and the charge sent to Staff charges" : ""}.` };
  } catch (e) {
    if (e instanceof ZodError) return { error: e.issues[0]!.message };
    console.error(e);
    return { error: "Could not save the adjustment." };
  }
}

export async function chargeAction(_: ActionState, form: FormData): Promise<ActionState> {
  const shop = await requirePermission("inventory.charge_staff");
  const id = String(form.get("id"));
  const status = String(form.get("status") || "");
  const response = form.get("staffResponse");
  if (status && !CHARGE_STATUSES.includes(status as ChargeStatus)) return { error: "Unknown status" };
  await withTenant(getDb(), shop.orgId, async (tx) => {
    await updateStaffCharge(tx, id, { ...(status ? { status: status as ChargeStatus } : {}), ...(response != null ? { staffResponse: String(response) || null } : {}) }, shop.userId);
    await audit(tx, { orgId: shop.orgId, userId: shop.userId, action: "staff_charge.updated", entity: "staff_charge", entityId: id, data: { status: status || undefined } });
  });
  revalidatePath("/app/stock/charges");
  return { ok: "Saved." };
}
