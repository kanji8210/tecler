"use server";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { eq, getDb, organization, user } from "@tecler/db";
import type { ActionState } from "@/components/form-kit";
import { logAdmin, requireSuperAdmin } from "@/lib/admin";
import { firstBackup, setBackupPlan } from "@/lib/backups";
import { billingDay, endOfDay } from "@/lib/billing";
import { getAuth } from "@/lib/auth";
import { kes } from "@/lib/utils";

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

async function findShop(id: string) {
  if (!id) return null;
  const [shop] = await getDb().select().from(organization).where(eq(organization.id, id)).limit(1);
  return shop ?? null;
}

function refresh(shopId: string) {
  revalidatePath("/admin");
  revalidatePath("/admin/activity");
  revalidatePath(`/admin/shops/${shopId}`);
}

/** Pause a shop: its people can't use the back office or tills until it is switched back on. Nothing is deleted. */
export async function suspendShopAction(_: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireSuperAdmin();
  const shop = await findShop(text(form, "shopId"));
  if (!shop) return { error: "That shop doesn't exist any more." };
  if (shop.suspendedAt) return { error: "This shop is already paused." };
  const reason = text(form, "reason").slice(0, 500);
  if (reason.length < 3) return { error: "Write why you're pausing it, so other admins know." };
  await getDb().update(organization).set({ suspendedAt: new Date(), suspendedReason: reason }).where(eq(organization.id, shop.id));
  await logAdmin(admin, "shop.suspend", { orgId: shop.id, data: { reason } });
  refresh(shop.id);
  return { ok: `${shop.name} is paused.` };
}

export async function reactivateShopAction(_: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireSuperAdmin();
  const shop = await findShop(text(form, "shopId"));
  if (!shop) return { error: "That shop doesn't exist any more." };
  if (!shop.suspendedAt) return { error: "This shop isn't paused." };
  await getDb().update(organization).set({ suspendedAt: null, suspendedReason: null }).where(eq(organization.id, shop.id));
  await logAdmin(admin, "shop.reactivate", { orgId: shop.id, data: { pausedSince: shop.suspendedAt.toISOString(), pausedFor: shop.suspendedReason } });
  refresh(shop.id);
  return { ok: `${shop.name} is back on.` };
}

/** Record that a shop paid, and until when. Saving again with another date corrects it; the log keeps both. */
export async function recordPaymentAction(_: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireSuperAdmin();
  const shop = await findShop(text(form, "shopId"));
  if (!shop) return { error: "That shop doesn't exist any more." };
  const until = endOfDay(text(form, "until"));
  if (!until) return { error: "Pick the last day this payment covers." };
  if (until.getTime() > Date.now() + 3 * 366 * 24 * 3600 * 1000) return { error: "That date is more than three years away. Check the year." };
  const amount = Number(text(form, "amount"));
  if (!text(form, "amount") || !Number.isFinite(amount) || amount < 0) return { error: "Enter the amount paid." };
  const reference = text(form, "reference").slice(0, 60);
  await getDb().update(organization).set({ paidUntil: until }).where(eq(organization.id, shop.id));
  const reason = `${kes(amount)}${reference ? `, ${reference}` : ""}, covers up to ${billingDay(until)}`;
  await logAdmin(admin, "shop.paid", { orgId: shop.id, data: { reason, amount, reference, until: until.toISOString() } });
  refresh(shop.id);
  return { ok: `${shop.name} is paid up to ${billingDay(until)}.` };
}

export async function setBackupPlanAction(_: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireSuperAdmin();
  const shop = await findShop(text(form, "shopId"));
  if (!shop) return { error: "That shop doesn't exist any more." };
  const on = text(form, "on") === "true";
  const problem = await setBackupPlan(shop.id, on, admin.id);
  if (problem) return { error: problem };
  await logAdmin(admin, on ? "shop.backup_on" : "shop.backup_off", { orgId: shop.id });
  if (on) after(() => firstBackup(shop.id, shop.name));
  refresh(shop.id);
  return { ok: on ? "Backup is on." : "Backup is off. Saved copies stay for 30 days." };
}

/** Send a person in a shop their confirm-email link again. */
export async function resendVerificationAction(_: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireSuperAdmin();
  const shopId = text(form, "shopId");
  const userId = text(form, "userId");
  const db = getDb();
  const [person] = await db
    .select({ id: user.id, email: user.email, verified: user.emailVerified })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (!person) return { error: "That person doesn't exist any more." };
  if (person.verified) return { error: "They have already confirmed their email." };
  try {
    await getAuth().api.sendVerificationEmail({ body: { email: person.email, callbackURL: "/app" } });
  } catch {
    return { error: "The email couldn't be sent. Check the email settings (SMTP) and try again." };
  }
  await logAdmin(admin, "user.resend_verification", { orgId: shopId || null, userId: person.id });
  refresh(shopId);
  return { ok: `Link sent to ${person.email}.` };
}
