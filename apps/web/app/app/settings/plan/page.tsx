import { ActionForm, Field } from "@/components/form-kit";
import { Card } from "@/components/ui/card";
import { MONTHLY_PRICE, billingDay, discountText, ksh, nextPrice } from "@/lib/billing";
import { shopDiscount } from "@/lib/coupons";
import { requirePermission } from "@/lib/session";
import { redeemCouponAction } from "./actions";

export const dynamic = "force-dynamic";

/** What the shop pays for TECLER, until when it's covered, and where to type a discount code. */
export default async function Plan() {
  const shop = await requirePermission("settings.billing");
  const s = shop.billing;
  const { price, discount } = nextPrice(s, await shopDiscount(shop.orgId));

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <h1 className="font-display text-3xl font-bold">Plan and payment</h1>

      <Card>
        <p className="font-display text-4xl font-bold">{ksh(price)} <span className="text-base font-normal text-muted">a month</span></p>
        {discount && (
          <p className="mt-1 text-sm text-muted">
            {ksh(MONTHLY_PRICE)} with {discount.code}, {discountText(discount)}.{" "}
            {discount.endsAt ? `Your discount covers months that start before ${billingDay(discount.endsAt)}.` : "Your discount has no end date."}
          </p>
        )}
        <p className="mt-4 text-sm">
          {s.kind === "trial" && `You're on the free trial until ${billingDay(s.until)}. Your first payment is for the month after that.`}
          {s.kind === "paid" && `You're paid up to ${billingDay(s.until)}.`}
          {s.kind === "due" && `${s.paidBefore ? "Your last payment covered you" : "Your free trial ran"} until ${billingDay(s.since)}. Your shop and tills keep working. We'll be in touch about payment.`}
        </p>
        <p className="mt-2 text-sm text-muted">The price covers the whole shop, with all its branches, tills and staff.</p>
      </Card>

      {!discount && (
        <Card>
          <h2 className="font-display text-lg font-bold">Have a discount code?</h2>
          <ActionForm action={redeemCouponAction} submit="Use code" pendingLabel="Checking…" className="mt-4 sm:grid-cols-[1fr_auto] lg:grid-cols-[1fr_auto]">
            <Field label="Code" name="code" required maxLength={20} autoCapitalize="characters" autoComplete="off" />
          </ActionForm>
        </Card>
      )}
    </div>
  );
}
