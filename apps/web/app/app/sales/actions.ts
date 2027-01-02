"use server";
import { revalidatePath } from "next/cache";
import { getDb, withTenant } from "@tecler/db";
import { REFUND_METHODS, TillError, closeShift, createRefund } from "@tecler/module-pos/till";
import { audit } from "@tecler/module-settings/server";
import type { ActionState } from "@/components/form-kit";
import { can, requireShop } from "@/lib/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Refund some of a sale's items. The form sends qty_<lineNo> for each line. */
export async function refundAction(_: ActionState, form: FormData): Promise<ActionState> {
  const shop = await requireShop();
  if (!can(shop, "pos.refund")) return { error: "You don't have permission to refund." };
  const saleId = String(form.get("saleId") ?? "");
  if (!UUID.test(saleId)) return { error: "That sale doesn't exist." };
  const lines = [...form.entries()]
    .filter(([k]) => k.startsWith("qty_"))
    .map(([k, v]) => ({ lineNo: Number(k.slice(4)), quantity: Number(v || 0) }))
    .filter((l) => Number.isInteger(l.lineNo) && l.lineNo > 0 && Number.isFinite(l.quantity) && l.quantity >= 0);
  // No method is sent for an invoice on a customer's account.
  const method = (form.get("method") ?? undefined) as (typeof REFUND_METHODS)[number] | undefined;
  if (method && !REFUND_METHODS.includes(method)) return { error: "Choose how the money goes back." };
  try {
    const r = await withTenant(getDb(), shop.orgId, async (tx) => {
      const r = await createRefund(tx, shop.orgId, {
        saleId, lines, method,
        reference: String(form.get("reference") ?? "") || null,
        reason: String(form.get("reason") ?? ""),
      }, { userId: shop.userId, refundMax: shop.limits.refundMax });
      await audit(tx, { orgId: shop.orgId, userId: shop.userId, action: "sale.refunded", entity: "sale", entityId: saleId, data: { creditNoteId: r.id, total: r.total, method: method ?? "account", reason: form.get("reason") } });
      return r;
    });
    revalidatePath(`/app/sales/${saleId}`);
    revalidatePath("/app/sales");
    if (r.account) {
      revalidatePath("/app/customers", "layout");
      const kesText = (v: number) => `KES ${v.toLocaleString("en-KE", { minimumFractionDigits: 2 })}`;
      const { customerName, stillOwed, freed } = r.account;
      return {
        ok: [
          `Credit note of ${kesText(r.total)} recorded and the items are back in stock.`,
          stillOwed > 0 ? `${customerName} still owes ${kesText(stillOwed)} on this invoice.` : `${customerName} owes nothing more on this invoice.`,
          freed > 0 ? `${kesText(freed)} they had already paid is kept on their account. Use it from Customer payments.` : "",
        ].filter(Boolean).join(" "),
      };
    }
    return { ok: `Refunded KES ${r.total.toLocaleString("en-KE", { minimumFractionDigits: 2 })}. The items are back in stock.` };
  } catch (e) {
    if (e instanceof TillError) return { error: e.message };
    if (e instanceof Error && "issues" in e) return { error: (e as unknown as { issues: { message: string }[] }).issues.map((i) => i.message).join(", ") };
    return { error: "Could not record the refund." };
  }
}

/** A manager closes a shift a cashier left open, with the cash counted. */
export async function closeShiftAction(_: ActionState, form: FormData): Promise<ActionState> {
  const shop = await requireShop();
  if (!can(shop, "pos.shift_close")) return { error: "You don't have permission to close shifts." };
  try {
    const s = await withTenant(getDb(), shop.orgId, async (tx) => {
      const s = await closeShift(tx, shop.userId, {
        shiftId: String(form.get("shiftId") ?? ""),
        countedCash: form.get("countedCash") === "" ? undefined : form.get("countedCash"),
        note: String(form.get("note") ?? "") || null,
      }, { anyCashier: true });
      await audit(tx, { orgId: shop.orgId, userId: shop.userId, action: "shift.closed", entity: "shift", entityId: s.id, data: { number: s.number, expectedCash: s.expectedCash, countedCash: s.countedCash, cashVariance: s.cashVariance } });
      return s;
    });
    revalidatePath("/app/sales/shifts");
    return { ok: `Shift ${s.number} closed.` };
  } catch (e) {
    if (e instanceof TillError) return { error: e.message };
    if (e instanceof Error && "issues" in e) return { error: (e as unknown as { issues: { message: string }[] }).issues.map((i) => i.message).join(", ") };
    return { error: "Could not close the shift." };
  }
}
