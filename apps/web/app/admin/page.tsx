import Link from "next/link";
import type { Metadata } from "next";
import { Stat } from "@/app/app/_dashboards/shared";
import { Card } from "@/components/ui/card";
import { ButtonForm } from "@/components/form-kit";
import { SHOP_FILTERS, billingLabel, filterShops, loadRecentSignUps, loadShops, loadUserTotals, setupStage, type ShopFilter } from "@/lib/admin";
import { resendVerificationAction } from "./actions";
import { cn, kes } from "@/lib/utils";

export const metadata: Metadata = { title: "Platform admin" };

const DAY = 24 * 3600 * 1000;
const when = (d: Date | null) =>
  d ? d.toLocaleString("en-KE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" }) : "Never";
const day = (d: Date) => d.toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Nairobi" });

const TONE = { ok: "bg-teal/10 text-teal-deep", warn: "bg-amber/20 text-ink", muted: "bg-mist text-muted", bad: "bg-red-100 text-red-800" };

export default async function AdminHome({ searchParams }: { searchParams: Promise<{ q?: string; show?: string; paused?: string }> }) {
  const sp = await searchParams;
  const q = (sp.q ?? "").slice(0, 100);
  const show: ShopFilter = sp.show && sp.show in SHOP_FILTERS ? (sp.show as ShopFilter) : "all";
  const now = new Date();
  const [shops, signUps, users] = await Promise.all([loadShops(now), loadRecentSignUps(now), loadUserTotals(now)]);
  const listed = filterShops(shops, q, show, now);
  const paused = shops.filter((s) => s.suspendedAt).length;
  const href = (next: Partial<{ q: string; show: string }>) => {
    const p = new URLSearchParams();
    const nq = next.q ?? q;
    const ns = next.show ?? show;
    if (nq) p.set("q", nq);
    if (ns !== "all") p.set("show", ns);
    const qs = p.toString();
    return qs ? `/admin?${qs}` : "/admin";
  };
  const newShops = shops.filter((s) => now.getTime() - s.createdAt.getTime() < 7 * DAY).length;
  const active = shops.filter((s) => s.lastSaleAt && now.getTime() - s.lastSaleAt.getTime() < 7 * DAY).length;
  const salesToday = shops.reduce((t, s) => t + s.salesToday, 0);
  const salesTodayCount = shops.reduce((t, s) => t + s.salesTodayCount, 0);
  const sales30 = shops.reduce((t, s) => t + s.sales30d, 0);
  const tills = shops.reduce((t, s) => t + s.tills, 0);
  const tillsToday = shops.reduce((t, s) => t + s.tillsSeenToday, 0);
  const stuckTills = shops.reduce((t, s) => t + s.tillsWithWaitingSales, 0);
  const noShop = signUps.filter((u) => u.shops.length === 0);

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted">{now.toLocaleDateString("en-KE", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Nairobi" })}</p>
          <h1 className="font-display text-3xl font-bold">All shops</h1>
        </div>
      </header>

      {sp.paused === "1" && (
        <p role="status" className="rounded-2xl border border-red-300 bg-red-50 p-4 text-sm">
          Your own shop is paused, so it can&apos;t be opened. Switch it back on from its page below if you need it.
        </p>
      )}

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Shops" value={String(shops.length)} note={`${newShops} new this week`} />
        <Stat label="Selling this week" value={String(active)} note={`of ${shops.length} shops made a sale in 7 days`} />
        <Stat label="Sales today, all shops" value={kes(salesToday)} note={`${salesTodayCount} sales · ${kes(sales30)} in 30 days`} />
        <Stat
          label="Tills"
          value={String(tills)}
          note={`${tillsToday} checked in today${stuckTills ? ` · ${stuckTills} with sales stuck` : ""}${paused ? ` · ${paused} ${paused === 1 ? "shop" : "shops"} paused` : ""}`}
          tone={stuckTills ? "warn" : undefined}
          href={stuckTills ? href({ show: "stuck" }) : undefined}
        />
      </section>

      <Card className="p-0">
        <div className="flex flex-wrap items-baseline justify-between gap-2 p-5 pb-3">
          <h2 className="font-display text-lg font-bold">Shops</h2>
          <p className="text-sm text-muted">{users.total} accounts · {users.verified} confirmed their email · {users.week} new this week</p>
        </div>
        <div className="flex flex-col gap-3 px-5 pb-4">
          <form action="/admin" className="flex flex-wrap gap-2" role="search">
            {show !== "all" && <input type="hidden" name="show" value={show} />}
            <label htmlFor="q" className="sr-only">Search shops</label>
            <input
              id="q"
              name="q"
              type="search"
              defaultValue={q}
              placeholder="Shop, owner or email"
              className="min-h-11 w-full max-w-sm rounded-lg border border-line bg-white px-3 text-sm"
            />
            <button type="submit" className="min-h-11 rounded-lg border border-line px-4 text-sm font-semibold hover:border-teal">Search</button>
            {q && <Link href={href({ q: "" })} className="self-center text-sm text-teal underline">Clear</Link>}
          </form>
          <nav aria-label="Show" className="flex flex-wrap gap-2">
            {(Object.keys(SHOP_FILTERS) as ShopFilter[]).map((f) => (
              <Link
                key={f}
                href={href({ show: f })}
                aria-current={f === show ? "page" : undefined}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs font-semibold",
                  f === show ? "border-teal bg-teal text-white" : "border-line text-muted hover:border-teal",
                )}
              >
                {SHOP_FILTERS[f]}
              </Link>
            ))}
          </nav>
        </div>
        {shops.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-muted">No shops yet.</p>
        ) : listed.length === 0 ? (
          <p className="border-t border-line px-5 py-5 text-sm text-muted">No shops match. <Link href="/admin" className="text-teal underline">Show all shops</Link></p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[56rem] text-sm">
              <thead className="border-y border-line bg-mist/60 text-left text-muted">
                <tr>
                  <th className="px-5 py-2 font-medium">Shop</th>
                  <th className="px-3 py-2 font-medium">Owner</th>
                  <th className="px-3 py-2 font-medium">Stage and payment</th>
                  <th className="px-3 py-2 text-right font-medium">Products</th>
                  <th className="px-3 py-2 text-right font-medium">Tills</th>
                  <th className="px-3 py-2 text-right font-medium">Today</th>
                  <th className="px-3 py-2 text-right font-medium">30 days</th>
                  <th className="px-5 py-2 font-medium">Last sale</th>
                </tr>
              </thead>
              <tbody>
                {listed.map((s) => {
                  const stage = setupStage(s);
                  const pay = billingLabel(s.billing);
                  return (
                    <tr key={s.id} className="border-b border-line last:border-0 hover:bg-mist/40">
                      <td className="min-w-[13rem] px-5 py-3">
                        <Link href={`/admin/shops/${s.id}`} className="font-semibold text-teal underline">{s.name}</Link>
                        <p className="text-xs text-muted">Since {day(s.createdAt)} · {s.branches} {s.branches === 1 ? "branch" : "branches"} · {s.staff} {s.staff === 1 ? "person" : "people"}</p>
                      </td>
                      <td className="px-3 py-3">
                        {s.owner ? (
                          <>
                            <p>{s.owner.name}</p>
                            <p className="text-xs text-muted">{s.owner.email}{s.owner.verified ? "" : " · email not confirmed"}</p>
                          </>
                        ) : (
                          <span className="text-muted">No owner</span>
                        )}
                      </td>
                      <td className="px-3 py-3"><span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold", TONE[stage.tone])}>{stage.label}</span><br /><span className={cn("mt-1 inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold", TONE[pay.tone])}>{pay.label}</span></td>
                      <td className="px-3 py-3 text-right tabular-nums">{s.products}</td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        {s.tills}
                        {s.tillsWithWaitingSales > 0 && <span className="ml-1 text-xs text-red-700">({s.tillsWithWaitingSales} stuck)</span>}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">{kes(s.salesToday)}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{kes(s.sales30d)}</td>
                      <td className="px-5 py-3 text-muted">{when(s.lastSaleAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="p-0">
        <div className="flex flex-wrap items-baseline justify-between gap-2 p-5 pb-3">
          <h2 className="font-display text-lg font-bold">Sign-ups in the last 30 days</h2>
          {noShop.length > 0 && <p className="text-sm text-muted">{noShop.length} signed up but never named a shop</p>}
        </div>
        {signUps.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-muted">Nobody has signed up in the last 30 days.</p>
        ) : (
          <ul className="divide-y divide-line border-t border-line">
            {signUps.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
                <div>
                  <p className="font-medium">{u.name}</p>
                  <p className="text-xs text-muted">{u.email} · {when(u.createdAt)}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {u.shops.length ? <span className="text-muted">{u.shops.join(", ")}</span> : <span className="rounded-full bg-amber/20 px-2 py-0.5 text-xs font-semibold">No shop yet</span>}
                  {!u.verified && <span className="rounded-full bg-mist px-2 py-0.5 text-xs font-semibold text-muted">Email not confirmed</span>}
                  {!u.verified && <ButtonForm action={resendVerificationAction} label="Send link again" hidden={{ userId: u.id, shopId: "" }} showOk />}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
