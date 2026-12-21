import Link from "next/link";
import type { Metadata } from "next";
import { Stat } from "@/app/app/_dashboards/shared";
import { Card } from "@/components/ui/card";
import { loadRecentSignUps, loadShops, loadUserTotals, setupStage } from "@/lib/admin";
import { cn, kes } from "@/lib/utils";

export const metadata: Metadata = { title: "Platform admin" };

const DAY = 24 * 3600 * 1000;
const when = (d: Date | null) =>
  d ? d.toLocaleString("en-KE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" }) : "Never";
const day = (d: Date) => d.toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Nairobi" });

const TONE = { ok: "bg-teal/10 text-teal-deep", warn: "bg-amber/20 text-ink", muted: "bg-mist text-muted" };

export default async function AdminHome() {
  const now = new Date();
  const [shops, signUps, users] = await Promise.all([loadShops(now), loadRecentSignUps(now), loadUserTotals(now)]);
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
      <header>
        <p className="text-sm text-muted">{now.toLocaleDateString("en-KE", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Nairobi" })}</p>
        <h1 className="font-display text-3xl font-bold">All shops</h1>
      </header>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Shops" value={String(shops.length)} note={`${newShops} new this week`} />
        <Stat label="Selling this week" value={String(active)} note={`of ${shops.length} shops made a sale in 7 days`} />
        <Stat label="Sales today, all shops" value={kes(salesToday)} note={`${salesTodayCount} sales · ${kes(sales30)} in 30 days`} />
        <Stat
          label="Tills"
          value={String(tills)}
          note={`${tillsToday} checked in today${stuckTills ? ` · ${stuckTills} with sales stuck` : ""}`}
          tone={stuckTills ? "warn" : undefined}
        />
      </section>

      <Card className="p-0">
        <div className="flex flex-wrap items-baseline justify-between gap-2 p-5 pb-3">
          <h2 className="font-display text-lg font-bold">Shops</h2>
          <p className="text-sm text-muted">{users.total} accounts · {users.verified} confirmed their email · {users.week} new this week</p>
        </div>
        {shops.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-muted">No shops yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[56rem] text-sm">
              <thead className="border-y border-line bg-mist/60 text-left text-muted">
                <tr>
                  <th className="px-5 py-2 font-medium">Shop</th>
                  <th className="px-3 py-2 font-medium">Owner</th>
                  <th className="px-3 py-2 font-medium">Stage</th>
                  <th className="px-3 py-2 text-right font-medium">Products</th>
                  <th className="px-3 py-2 text-right font-medium">Tills</th>
                  <th className="px-3 py-2 text-right font-medium">Today</th>
                  <th className="px-3 py-2 text-right font-medium">30 days</th>
                  <th className="px-5 py-2 font-medium">Last sale</th>
                </tr>
              </thead>
              <tbody>
                {shops.map((s) => {
                  const stage = setupStage(s);
                  return (
                    <tr key={s.id} className="border-b border-line last:border-0 hover:bg-mist/40">
                      <td className="px-5 py-3">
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
                      <td className="px-3 py-3"><span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold", TONE[stage.tone])}>{stage.label}</span></td>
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
                <div className="flex flex-wrap gap-2">
                  {u.shops.length ? <span className="text-muted">{u.shops.join(", ")}</span> : <span className="rounded-full bg-amber/20 px-2 py-0.5 text-xs font-semibold">No shop yet</span>}
                  {!u.verified && <span className="rounded-full bg-mist px-2 py-0.5 text-xs font-semibold text-muted">Email not confirmed</span>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
