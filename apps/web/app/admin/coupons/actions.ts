"use server";
import { revalidatePath } from "next/cache";
import { coupons, eq, getDb, dbFault } from "@tecler/db";
import type { ActionState } from "@/components/form-kit";
import { logAdmin, requireSuperAdmin } from "@/lib/admin";
import { MONTHLY_PRICE, discountText, endOfDay, ksh } from "@/lib/billing";
import { cleanCode } from "@/lib/coupons";

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
/** A whole number of at least 1, null when left empty, undefined when it's something else. */
const count = (s: string) => (s === "" ? null : /^\d{1,6}$/.test(s) && Number(s) > 0 ? Number(s) : undefined);

export async function createCouponAction(_: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireSuperAdmin();
  const code = cleanCode(text(form, "code"));
  if (!/^[A-Z0-9-]{4,20}$/.test(code)) return { error: "Use 4 to 20 letters and numbers for the code, like KARIBU20." };
  const off = count(text(form, "off"));
  const percent = text(form, "kind") === "percent";
  if (!off || off > (percent ? 100 : MONTHLY_PRICE)) return { error: percent ? "Enter a discount from 1 to 100 percent." : `Enter a discount from KSh 1 to ${ksh(MONTHLY_PRICE)}.` };
  const months = count(text(form, "months"));
  if (months === undefined || (months && months > 60)) return { error: "Months must be a whole number up to 60, or empty for always." };
  const maxShops = count(text(form, "maxShops"));
  if (maxShops === undefined) return { error: "The number of shops must be a whole number, or empty for no limit." };
  const until = text(form, "expires");
  const expiresAt = until ? endOfDay(until) : null;
  if (until && (!expiresAt || expiresAt < new Date())) return { error: "Pick a last day that hasn't passed." };
  const row = { code, percentOff: percent ? off : null, amountOff: percent ? null : off, months, maxShops, expiresAt };
  try {
    await getDb().insert(coupons).values(row);
  } catch (e) {
    if (dbFault(e)?.code === "23505") return { error: `There is already a code ${code}.` };
    throw e;
  }
  await logAdmin(admin, "coupon.create", { data: { reason: `${code}, ${discountText(row)}` } });
  revalidatePath("/admin/coupons");
  return { ok: `${code} is ready to give out.` };
}

export async function toggleCouponAction(_: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireSuperAdmin();
  const active = text(form, "active") === "true";
  const [c] = await getDb().update(coupons).set({ active }).where(eq(coupons.id, text(form, "id"))).returning({ code: coupons.code });
  if (!c) return { error: "That code doesn't exist any more." };
  await logAdmin(admin, active ? "coupon.on" : "coupon.off", { data: { reason: c.code } });
  revalidatePath("/admin/coupons");
  return { ok: active ? "Switched on" : "Switched off" };
}
