import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Check, X } from "lucide-react";
import { Stat } from "@/app/app/_dashboards/shared";
import { Card } from "@/components/ui/card";
import { ActionForm, ButtonForm, Field } from "@/components/form-kit";
import { billingLabel, loadAdminLog, loadShopDetail, setupStage } from "@/lib/admin";
import { reactivateShopAction, recordPaymentAction, resendVerificationAction, setBackupPlanAction, suspendShopAction } from "../../actions";
import { billingDay, discountText, ksh, nextPaidUntil, nextPrice } from "@/lib/billing";
import { lastBackup } from "@/lib/backups";
import { backupsReady } from "@/lib/backup-storage";
import { shopDiscount } from "@/lib/coupons";
import { kes } from "@/lib/utils";

export const metadata: Metadata = { title: "Shop · Platform admin" };

const DAY = 24 * 3600 * 1000;
const when = (d: Date | null) =>
  d ? d.toLocaleString("en-KE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" }) : "Never";
const ROLE: Record<string, string> = { owner: "Owner", manager: "Manager", supervisor: "Supervisor", cashier: "Cashier", stock_clerk: "Stock clerk", accountant: "Accountant", member: "Member", admin: "Admin" };
const PAY: Record<string, string> = { mpesa: "M-Pesa", pesapal: "Pesapal", card: "Card terminal", etims: "KRA eTIMS", sms: "SMS" };

function Item({ done, children }: { done: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-2 text-sm">
      {done ? <Check size={16} className="text-teal" aria-label="Done" /> : <X size={16} className="text-muted" aria-label="Not yet" />}
      <span className={done ? "" : "text-muted"}>{children}</span>
    </li>
  );
}

export default async function AdminShop({ params }: { params: Promise<{ shopId: string }> }) {
  const { shopId } = await params;
  const now = new Date();
  const [detail, adminLog, coupon, copy] = await Promise.all([loadShopDetail(shopId, now), loadAdminLog(shopId, 20), shopDiscount(shopId), lastBackup(shopId)]);
  if (!detail) notFound();
  const { shop, settings, people, branches, tills, days } = detail;
  const stage = setupStage(shop);
  const next = nextPrice(shop.billing, coupon, now, shop.backupPlan);
  const max = Math.max(1, ...days.map((d) => d.total));
  const last14 = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(now.getTime() + 3 * 3600 * 1000 - (13 - i) * DAY).toISOString().slice(0, 10);
    return days.find((x) => x.day === d) ?? { day: d, total: 0, count: 0 };
  });

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/admin" className="text-sm text-teal underline">All shops</Link>
        <h1 className="mt-1 font-display text-3xl font-bold">{shop.name}</h1>
        <p className="text-sm text-muted">
          {stage.label} · {billingLabel(shop.billing).label.toLowerCase()} · signed up {when(shop.createdAt)}
          {shop.owner ? ` · owner ${shop.owner.name}, ${shop.owner.email}` : ""}
        </p>
      </div>

      {shop.suspendedAt && (
        <div role="status" className="flex flex-col gap-3 rounded-2xl border border-red-300 bg-red-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm">
            <span className="font-semibold">Paused since {when(shop.suspendedAt)}.</span> Nobody in this shop can use the back office or send
            sales from a till. {shop.suspendedReason ? `Reason: ${shop.suspendedReason}` : ""}
          </p>
          <ButtonForm
            action={reactivateShopAction}
            label="Switch the shop back on"
            variant="primary"
            hidden={{ shopId: shop.id }}
            confirm={`Switch ${shop.name} back on? Its people can sign in and its tills send their waiting sales again.`}
          />
        </div>
      )}

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Sales today" value={kes(shop.salesToday)} note={`${shop.salesTodayCount} sales`} />
        <Stat label="Last 30 days" value={kes(shop.sales30d)} note={`${shop.sales30dCount} sales`} />
        <Stat label="Products" value={String(shop.products)} />
        <Stat label="Last sale" value={shop.lastSaleAt ? when(shop.lastSaleAt) : "None yet"} />
      </section>

      <Card>
        <h2 className="font-display text-lg font-bold">Payment</h2>
        <p className="mt-2 text-sm text-muted">
          {shop.billing.kind === "trial" && `On the free trial until ${billingDay(shop.billing.until)}.`}
          {shop.billing.kind === "paid" && `Paid up to ${billingDay(shop.billing.until)}.`}
          {shop.billing.kind === "due" && `${shop.billing.paidBefore ? "The last payment" : "The free trial"} ran out on ${billingDay(shop.billing.since)}. The owner sees a reminder, and nothing has stopped.`}
          {` The next month costs ${ksh(next.price)}${next.discount ? ` with ${next.discount.code} (${discountText(next.discount)})` : ""}.`}
          {" "}To correct a payment, save it again with the right date.
        </p>
        <ActionForm action={recordPaymentAction} submit="Record payment" pendingLabel="Saving…" className="mt-4 sm:grid-cols-3">
          <input type="hidden" name="shopId" value={shop.id} />
          <Field label="Amount paid (KSh)" name="amount" type="number" min={0} step="0.01" required defaultValue={next.price} />
          <Field label="M-Pesa code or note" name="reference" maxLength={60} />
          <Field label="Paid up to and including" name="until" type="date" required defaultValue={nextPaidUntil(shop.billing, now)} />
        </ActionForm>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 text-sm">
          <p>
            {shop.backupPlan ? `Plan with backup. Last copy: ${copy ? when(copy.createdAt) : "none yet"}.` : "Plan without backup."}
            {shop.backupPlan && now.getTime() - (copy?.createdAt.getTime() ?? 0) > 2 * DAY && <span className="ml-1 font-semibold text-red-700">No copy in the last two days.</span>}
            {!shop.backupPlan && !backupsReady() && <span className="text-muted"> Backup needs file storage first: connect a private Blob store in Vercel.</span>}
          </p>
          {(shop.backupPlan || backupsReady()) && (
            <ButtonForm action={setBackupPlanAction} label={shop.backupPlan ? "Move to the plan without backup" : "Move to the plan with backup"} hidden={{ shopId: shop.id, on: String(!shop.backupPlan) }} showOk />
          )}
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <h2 className="font-display text-lg font-bold">Getting started</h2>
          <ul className="mt-3 flex flex-col gap-2">
            <Item done={Boolean(shop.owner?.verified)}>Owner confirmed their email</Item>
            <Item done={shop.products > 0}>Products added ({shop.products})</Item>
            <Item done={shop.tills > 0}>A till set up ({shop.tills})</Item>
            <Item done={Boolean(shop.lastSaleAt)}>First sale made</Item>
            <Item done={people.length > 1}>Staff added ({people.length - 1})</Item>
            <Item done={shop.kraPin}>KRA PIN entered</Item>
            <Item done={shop.paymentsConnected.length > 0}>
              Payments connected{shop.paymentsConnected.length ? ` (${shop.paymentsConnected.map((p) => PAY[p] ?? p).join(", ")})` : ""}
            </Item>
          </ul>
        </Card>

        <Card className="lg:col-span-2">
          <h2 className="font-display text-lg font-bold">Sales, last 14 days</h2>
          <div className="mt-4 flex h-36 items-end gap-1.5" role="img" aria-label="Daily sales for the last 14 days">
            {last14.map((d) => (
              <div key={d.day} className="flex flex-1 flex-col items-center gap-1" title={`${d.day}: ${kes(d.total)} (${d.count} sales)`}>
                <div className="w-full rounded-t bg-teal" style={{ height: `${Math.max(2, (d.total / max) * 120)}px`, opacity: d.total ? 1 : 0.2 }} />
                <span className="text-[10px] text-muted">{d.day.slice(8)}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="font-display text-lg font-bold">People</h2>
          <ul className="mt-3 divide-y divide-line text-sm">
            {people.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2 py-2">
                <div>
                  <p className="font-medium">{p.name}</p>
                  <p className="text-xs text-muted">{p.email}{p.verified ? "" : " · email not confirmed"}</p>
                </div>
                <div className="flex items-center gap-3">
                  {!p.verified && <ButtonForm action={resendVerificationAction} label="Send link again" hidden={{ userId: p.id, shopId: shop.id }} showOk />}
                  <span className="text-muted">{ROLE[p.role] ?? p.role}</span>
                </div>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <h2 className="font-display text-lg font-bold">Tills</h2>
          {tills.length === 0 ? (
            <p className="mt-3 text-sm text-muted">No till set up yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-line text-sm">
              {tills.map((t, i) => (
                <li key={i} className="flex items-center justify-between gap-2 py-2">
                  <div>
                    <p className="font-medium">{t.name}{t.revoked ? " (removed)" : ""}</p>
                    <p className="text-xs text-muted">{t.platform ?? "Unknown"}{t.installed ? ", installed" : ", in the browser"}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-muted">Synced {when(t.lastSyncAt)}</p>
                    {(t.pendingSales > 0 || t.failedSales > 0) && (
                      <p className="text-xs text-red-700">{t.pendingSales} waiting · {t.failedSales} turned down</p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card>
        <h2 className="font-display text-lg font-bold">Registration</h2>
        <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          <div><dt className="text-muted">Registered name</dt><dd>{settings?.legalName || "Not given"}</dd></div>
          <div><dt className="text-muted">KRA PIN</dt><dd>{settings?.kraPin || "Not given"}</dd></div>
          <div><dt className="text-muted">Phone</dt><dd>{settings?.phone || "Not given"}</dd></div>
          <div><dt className="text-muted">Email</dt><dd>{settings?.email || "Not given"}</dd></div>
          <div><dt className="text-muted">Address</dt><dd>{settings?.address || "Not given"}</dd></div>
          <div><dt className="text-muted">Branches</dt><dd>{branches.map((b) => b.name).join(", ")}</dd></div>
        </dl>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="font-display text-lg font-bold">Pause this shop</h2>
          {shop.suspendedAt ? (
            <p className="mt-2 text-sm text-muted">It&apos;s paused. Use the button at the top of the page to switch it back on.</p>
          ) : (
            <>
              <p className="mt-2 text-sm text-muted">
                Its people are signed out of the back office and its tills stop sending sales until you switch it back on. Nothing is
                deleted, and sales made on a till stay saved there. Use it for unpaid accounts, abuse or test shops you no longer need.
              </p>
              <ActionForm action={suspendShopAction} submit="Pause shop" pendingLabel="Pausing…" className="mt-4 sm:grid-cols-[1fr_auto] lg:grid-cols-[1fr_auto]">
                <input type="hidden" name="shopId" value={shop.id} />
                <Field label="Why (only admins see this)" name="reason" required minLength={3} maxLength={500} placeholder="e.g. Test shop, not in use" />
              </ActionForm>
            </>
          )}
        </Card>

        <Card>
          <h2 className="font-display text-lg font-bold">What admins did here</h2>
          {adminLog.length === 0 ? (
            <p className="mt-3 text-sm text-muted">Nothing yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-line text-sm">
              {adminLog.map((r) => (
                <li key={r.id} className="py-2">
                  <p>{r.text}{r.data && typeof r.data === "object" && "reason" in r.data && r.data.reason ? `: ${String(r.data.reason)}` : ""}</p>
                  <p className="text-xs text-muted">{r.adminEmail} · {when(r.at)}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
