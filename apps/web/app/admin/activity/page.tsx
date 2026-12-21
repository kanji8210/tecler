import Link from "next/link";
import type { Metadata } from "next";
import { Card } from "@/components/ui/card";
import { loadPlatformActivity, type ActivityItem } from "@/lib/admin";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Activity · Platform admin" };

const KIND: Record<ActivityItem["kind"], { label: string; tone: string }> = {
  admin: { label: "Admin", tone: "bg-amber/30 text-ink" },
  signup: { label: "Sign-up", tone: "bg-teal/10 text-teal-deep" },
  shop: { label: "New shop", tone: "bg-teal/10 text-teal-deep" },
  shop_event: { label: "In a shop", tone: "bg-mist text-muted" },
};
const SHOW = { all: "Everything", admin: "Admins", signup: "Sign-ups", shop_event: "Inside shops" } as const;
const PERIODS = [1, 7, 30] as const;

const time = (d: Date) => d.toLocaleTimeString("en-KE", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" });
const dayKey = (d: Date) => d.toLocaleDateString("en-KE", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Nairobi" });

export default async function Activity({ searchParams }: { searchParams: Promise<{ days?: string; show?: string }> }) {
  const sp = await searchParams;
  const days = PERIODS.find((p) => String(p) === sp.days) ?? 7;
  const show = sp.show && sp.show in SHOW ? (sp.show as keyof typeof SHOW) : "all";
  const all = await loadPlatformActivity(days);
  const items = all.filter((i) => show === "all" || i.kind === show || (show === "signup" && i.kind === "shop"));
  const href = (d: number, s: string) => `/admin/activity?days=${d}${s === "all" ? "" : `&show=${s}`}`;

  const groups: { day: string; items: ActivityItem[] }[] = [];
  for (const i of items) {
    const d = dayKey(i.at);
    const g = groups.at(-1);
    if (g?.day === d) g.items.push(i);
    else groups.push({ day: d, items: [i] });
  }

  const chip = (active: boolean) =>
    cn("rounded-full border px-3 py-1 text-xs font-semibold", active ? "border-teal bg-teal text-white" : "border-line text-muted hover:border-teal");

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/admin" className="text-sm text-teal underline">All shops</Link>
        <h1 className="mt-1 font-display text-3xl font-bold">Activity across TECLER</h1>
        <p className="text-sm text-muted">Sign-ups, new shops, what admins did, and what people did inside each shop.</p>
      </div>

      <div className="flex flex-wrap gap-4">
        <nav aria-label="Period" className="flex flex-wrap gap-2">
          {PERIODS.map((p) => (
            <Link key={p} href={href(p, show)} aria-current={p === days ? "page" : undefined} className={chip(p === days)}>
              {p === 1 ? "Last 24 hours" : `Last ${p} days`}
            </Link>
          ))}
        </nav>
        <nav aria-label="Show" className="flex flex-wrap gap-2">
          {(Object.keys(SHOW) as (keyof typeof SHOW)[]).map((s) => (
            <Link key={s} href={href(days, s)} aria-current={s === show ? "page" : undefined} className={chip(s === show)}>
              {SHOW[s]}
            </Link>
          ))}
        </nav>
      </div>

      {groups.length === 0 ? (
        <Card><p className="text-sm text-muted">Nothing happened in this period.</p></Card>
      ) : (
        groups.map((g) => (
          <Card key={g.day} className="p-0">
            <h2 className="px-5 pb-2 pt-4 font-display text-base font-bold">{g.day}</h2>
            <ul className="divide-y divide-line border-t border-line">
              {g.items.map((i, n) => (
                <li key={n} className="flex flex-wrap items-center gap-3 px-5 py-2.5 text-sm">
                  <span className="w-12 shrink-0 tabular-nums text-muted">{time(i.at)}</span>
                  <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold", KIND[i.kind].tone)}>{KIND[i.kind].label}</span>
                  <span className="min-w-0 flex-1">
                    {i.who && <span className="font-medium">{i.who} </span>}
                    <span>{i.text}</span>
                    {i.shop && (
                      <>
                        {" · "}
                        <Link href={`/admin/shops/${i.shop.id}`} className="text-teal underline">{i.shop.name}</Link>
                      </>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        ))
      )}
    </div>
  );
}
