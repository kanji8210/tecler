"use server";
import { revalidatePath } from "next/cache";
import { eq, getDb, organization, user } from "@tecler/db";
import type { ActionState } from "@/components/form-kit";
import { logAdmin, requireSuperAdmin } from "@/lib/admin";
import { getAuth } from "@/lib/auth";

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
