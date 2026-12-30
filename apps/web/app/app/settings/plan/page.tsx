import { ActionForm, ButtonForm, Field } from "@/components/form-kit";
import { Card } from "@/components/ui/card";
import { billingDay, discountText, ksh, nextPrice, planPrice } from "@/lib/billing";
import { backupsReady } from "@/lib/backup-storage";
import { KEEP_DAYS, listBackups } from "@/lib/backups";
import { shopDiscount } from "@/lib/coupons";
import { requirePermission } from "@/lib/session";
import { redeemCouponAction, switchBackupAction } from "./actions";

export const dynamic = "force-dynamic";

const size = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

/** What the shop pays for TECLER, until when it's covered, and where to type a discount code. */
export default async function Plan() {
  const shop = await requirePermission("settings.billing");
  const s = shop.billing;
  const { price, discount } = nextPrice(s, await shopDiscount(shop.orgId), new Date(), shop.backupPlan);
  const extra = ksh(planPrice(true) - planPrice(false));
  const copies = await listBackups(shop.orgId);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <h1 className="font-display text-3xl font-bold">Plan and payment</h1>

      <Card>
        <p className="font-display text-4xl font-bold">{ksh(price)} <span className="text-base font-normal text-muted">a month</span></p>
        {discount && (
          <p className="mt-1 text-sm text-muted">
            {ksh(planPrice(shop.backupPlan))} with {discount.code}, {discountText(discount)}.{" "}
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

      {(shop.backupPlan || copies.length > 0 || backupsReady()) && (
        <Card>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-md">
              <h2 className="font-display text-lg font-bold">Backup</h2>
              <p className="mt-1 text-sm text-muted">
                {shop.backupPlan
                  ? `On. We save a copy of your shop's records every night and keep each one for ${KEEP_DAYS} days.`
                  : `For ${extra} more a month, we save a copy of your shop's records every night and keep each one for ${KEEP_DAYS} days. Download it as spreadsheets whenever you like.`}
              </p>
            </div>
            <ButtonForm
              action={switchBackupAction}
              label={shop.backupPlan ? "Switch off" : "Switch on backup"}
              variant={shop.backupPlan ? "outline" : "primary"}
              hidden={{ on: String(!shop.backupPlan) }}
              confirm={shop.backupPlan
                ? `Switch backup off? No new copies are made. The ones you have stay until they are ${KEEP_DAYS} days old.`
                : `Switch backup on for ${extra} more a month? It starts now and is added from your next payment.`}
            />
          </div>
          {copies.length > 0 ? (
            <ul className="mt-4 divide-y divide-line border-t border-line text-sm">
              {copies.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-medium">{c.createdAt.toLocaleString("en-KE", { timeZone: "Africa/Nairobi", dateStyle: "long", timeStyle: "short" })}</p>
                    <p className="text-xs text-muted">{(c.rows ?? 0).toLocaleString("en-KE")} records, {size(c.bytes ?? 0)}</p>
                  </div>
                  <a href={`/app/settings/plan/backups/${c.id}`} className="font-semibold text-teal underline" download>Download</a>
                </li>
              ))}
            </ul>
          ) : (
            shop.backupPlan && <p className="mt-4 border-t border-line pt-4 text-sm text-muted">Your first copy is being made. Open this page again in a minute.</p>
          )}
        </Card>
      )}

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
