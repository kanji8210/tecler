import "server-only";
import { couponRedemptions, coupons, desc, eq, getDb, sql } from "@tecler/db";
import { discountEnd, nextPrice, type BillingState, type Discount } from "./billing";

/** Codes are typed by people, so spaces and small letters don't matter. */
export const cleanCode = (s: string) => s.replace(/\s+/g, "").toUpperCase();

/** The discount of the code a shop used last. It may have run out: nextPrice decides. */
export async function shopDiscount(orgId: string): Promise<Discount | null> {
  const [row] = await getDb()
    .select({ code: coupons.code, percentOff: coupons.percentOff, amountOff: coupons.amountOff, endsAt: couponRedemptions.endsAt })
    .from(couponRedemptions)
    .innerJoin(coupons, eq(coupons.id, couponRedemptions.couponId))
    .where(eq(couponRedemptions.orgId, orgId))
    .orderBy(desc(couponRedemptions.redeemedAt))
    .limit(1);
  return row ?? null;
}

/** Puts a code on a shop. Returns what to tell the person when it can't. */
export async function redeemCoupon(orgId: string, typed: string, billing: BillingState, now = new Date()): Promise<string | null> {
  const code = cleanCode(typed);
  if (!code) return "Type your code.";
  if (nextPrice(billing, await shopDiscount(orgId), now).discount) return "Your shop already has a discount. You can add another code when it ends.";
  return getDb().transaction(async (tx) => {
    // The lock makes two shops wait for each other, so the last place on a code goes to one of them.
    const [coupon] = await tx.select().from(coupons).where(eq(coupons.code, code)).for("update").limit(1);
    if (!coupon || !coupon.active || (coupon.expiresAt && coupon.expiresAt <= now)) return "That code isn't valid. Check the spelling, or ask for a new one.";
    const [used] = await tx
      .select({ shops: sql<number>`count(*)::int`, here: sql<number>`(count(*) filter (where ${couponRedemptions.orgId} = ${orgId}))::int` })
      .from(couponRedemptions)
      .where(eq(couponRedemptions.couponId, coupon.id));
    if (used?.here) return "Your shop has already used that code.";
    if (coupon.maxShops !== null && (used?.shops ?? 0) >= coupon.maxShops) return "That code has been used up.";
    await tx.insert(couponRedemptions).values({ orgId, couponId: coupon.id, endsAt: discountEnd(billing, coupon.months, now) });
    return null;
  });
}

export async function listCoupons() {
  return getDb()
    .select({
      id: coupons.id, code: coupons.code, percentOff: coupons.percentOff, amountOff: coupons.amountOff, months: coupons.months,
      expiresAt: coupons.expiresAt, maxShops: coupons.maxShops, active: coupons.active,
      shops: sql<number>`count(${couponRedemptions.orgId})::int`,
    })
    .from(coupons)
    .leftJoin(couponRedemptions, eq(couponRedemptions.couponId, coupons.id))
    .groupBy(coupons.id)
    .orderBy(desc(coupons.createdAt));
}
