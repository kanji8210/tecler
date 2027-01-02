"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError } from "zod";
import { getDb, withTenant, type TenantTx } from "@tecler/db";
import { DeliveryError, addDeliveryPhoto, closeDelivery, closeRest, createDelivery, failDelivery, saleToDeliver, sendDelivery } from "@tecler/module-pos/deliveries";
import { audit } from "@tecler/module-settings/server";
import type { ActionState } from "@/components/form-kit";
import { salesAccess } from "@/lib/sales";
import { can, requireShop, type ShopContext } from "@/lib/session";

const text = (form: FormData, name: string) => String(form.get(name) ?? "");
/** The form sends qty_<lineNo> for each line. */
const quantities = (form: FormData) =>
  [...form.entries()].filter(([k]) => k.startsWith("qty_")).map(([k, v]) => ({ lineNo: Number(k.slice(4)), quantity: Number(v || 0) }));

/** Runs one change for someone allowed to deliver, writes it in the audit log and refreshes the screens. */
async function change(
  failed: string,
  work: (tx: TenantTx, shop: ShopContext, by: { userId: string; branchIds: string[] }) => Promise<{ id: string; action: string; data?: Record<string, unknown>; ok: string }>,
): Promise<ActionState & { id?: string }> {
  const shop = await requireShop();
  if (!can(shop, "pos.deliver")) return { error: "You don't have permission to handle deliveries." };
  try {
    const r = await withTenant(getDb(), shop.orgId, async (tx) => {
      const r = await work(tx, shop, { userId: shop.userId, branchIds: shop.branches.map((b) => b.id) });
      await audit(tx, { orgId: shop.orgId, userId: shop.userId, action: r.action, entity: "delivery_note", entityId: r.id, data: r.data });
      return r;
    });
    revalidatePath("/app/deliveries", "layout");
    return { ok: r.ok, id: r.id };
  } catch (e) {
    if (e instanceof ZodError) return { error: [...new Set(e.issues.map((i) => i.message))].join(" ") };
    if (e instanceof DeliveryError) return { error: e.message };
    console.error(e);
    return { error: failed };
  }
}

export async function createDeliveryAction(_: ActionState, form: FormData): Promise<ActionState> {
  const r = await change("Could not save the delivery note.", async (tx, shop, by) => {
    const saleId = text(form, "saleId");
    const sale = await saleToDeliver(tx, saleId, by.branchIds);
    // Sellers only deliver their own sales.
    if (!sale || (salesAccess(shop).ownOnly && sale.cashierId !== shop.userId)) throw new DeliveryError("That sale doesn't exist.");
    const d = await createDelivery(tx, shop.orgId, {
      saleId, deliverTo: text(form, "deliverTo"), address: text(form, "address"), phone: text(form, "phone"), deliverOn: text(form, "deliverOn"),
      driver: text(form, "driver"), vehicle: text(form, "vehicle"), note: text(form, "note"), lines: quantities(form),
    }, by);
    return { id: d.id, action: "delivery.created", data: { number: d.number, saleId, deliverTo: d.deliverTo }, ok: `${d.number} saved.` };
  });
  if (r.error || !r.id) return r;
  redirect(`/app/deliveries/${r.id}`);
}

export async function sendDeliveryAction(_: ActionState, form: FormData): Promise<ActionState> {
  return change("Could not send the delivery out.", async (tx, _shop, by) => {
    const d = await sendDelivery(tx, text(form, "noteId"), { driver: text(form, "driver"), vehicle: text(form, "vehicle") }, by);
    return { id: d.id, action: "delivery.sent", data: { number: d.number, driver: d.driver, vehicle: d.vehicle }, ok: `${d.number} is on the way.` };
  });
}

export async function closeDeliveryAction(_: ActionState, form: FormData): Promise<ActionState> {
  return change("Could not save what was received.", async (tx, shop, by) => {
    const d = await closeDelivery(tx, shop.orgId, {
      noteId: text(form, "noteId"), receivedBy: text(form, "receivedBy"), lines: quantities(form), outcomeNote: text(form, "outcomeNote"),
      signature: text(form, "signature"), photo: text(form, "photo"),
    }, by);
    return { id: d.id, action: "delivery.received", data: { number: d.number, status: d.status, receivedBy: d.receivedBy, note: d.outcomeNote }, ok: `${d.number} closed.` };
  });
}

export async function failDeliveryAction(_: ActionState, form: FormData): Promise<ActionState> {
  return change("Could not close the delivery note.", async (tx, _shop, by) => {
    const d = await failDelivery(tx, text(form, "noteId"), text(form, "reason"), by);
    return { id: d.id, action: "delivery.failed", data: { number: d.number, reason: d.outcomeNote }, ok: `${d.number} marked as not delivered.` };
  });
}

export async function addPhotoAction(_: ActionState, form: FormData): Promise<ActionState> {
  if (!text(form, "photo")) return { error: "Take or choose a photo first." };
  return change("Could not save the photo.", async (tx, shop, by) => {
    const d = await addDeliveryPhoto(tx, shop.orgId, text(form, "noteId"), text(form, "photo"), by);
    return { id: d.id, action: "delivery.photo_added", data: { number: d.number }, ok: "Photo saved." };
  });
}

export async function closeRestAction(_: ActionState, form: FormData): Promise<ActionState> {
  return change("Could not update the sale.", async (tx, _shop, by) => {
    const saleId = text(form, "saleId");
    await closeRest(tx, saleId, by);
    return { id: saleId, action: "delivery.rest_closed", data: { saleId }, ok: "Done." };
  });
}
