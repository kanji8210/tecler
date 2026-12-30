import Link from "next/link";
import type { ReactNode } from "react";
import { Wordmark } from "@/components/wordmark";
import { SidebarNav, type NavGroup } from "@/components/sidebar-nav";
import { SignOut } from "@/components/sign-out";
import { desc, eq, getDb, member, organization, sql } from "@tecler/db";
import { requireSuperAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";

/** How many shops the sidebar lists by name; the rest are on the shops table. */
const SIDEBAR_SHOPS = 12;

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const admin = await requireSuperAdmin();
  const db = getDb();
  const [[own], shops, [total]] = await Promise.all([
    db.select({ n: sql<number>`count(*)::int` }).from(member).where(eq(member.userId, admin.id)),
    db
      .select({ id: organization.id, name: organization.name, paused: sql<boolean>`${organization.suspendedAt} is not null` })
      .from(organization)
      .orderBy(desc(organization.createdAt))
      .limit(SIDEBAR_SHOPS),
    db.select({ n: sql<number>`count(*)::int` }).from(organization),
  ]);

  const groups: NavGroup[] = [
    {
      label: "Platform",
      items: [
        { label: "All shops", href: "/admin", icon: "LayoutDashboard" },
        { label: "Coupons", href: "/admin/coupons", icon: "Tags" },
        { label: "Activity", href: "/admin/activity", icon: "ScrollText" },
      ],
    },
    {
      label: (total?.n ?? 0) > SIDEBAR_SHOPS ? `Newest ${SIDEBAR_SHOPS} shops` : "Shops",
      items: shops.map((s) => ({ label: s.paused ? `${s.name} (paused)` : s.name, href: `/admin/shops/${s.id}`, icon: "Store" })),
    },
  ].filter((g) => g.items.length > 0);
  const initials = (admin.name || admin.email).split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();

  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <aside className="flex w-full flex-col gap-6 bg-teal-deep p-4 text-white md:sticky md:top-0 md:h-dvh md:w-64 md:overflow-y-auto">
        <div className="flex flex-col gap-2 px-3 pt-2">
          <Link href="/admin" aria-label="Platform admin home"><Wordmark size={24} light /></Link>
          <span className="w-fit rounded-full bg-amber px-2.5 py-0.5 text-xs font-bold text-teal-deep">Platform admin</span>
        </div>
        <SidebarNav groups={groups} home="/admin" label="Platform admin" />
        <div className="mt-auto flex flex-col gap-2 border-t border-white/10 pt-4">
          {own?.n ? (
            <Link href="/app" className="mx-3 rounded-lg bg-white/10 px-3 py-2 text-center text-sm font-semibold hover:bg-white/15">Go to my shop</Link>
          ) : (
            <Link href="/onboarding" className="mx-3 rounded-lg bg-white/10 px-3 py-2 text-center text-sm font-semibold hover:bg-white/15">Create a test shop</Link>
          )}
          <div className="flex items-center gap-3 px-3">
            <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-amber font-semibold text-teal-deep">{initials}</span>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{admin.name}</p>
              <p className="truncate text-xs text-white/60">{admin.email}</p>
            </div>
          </div>
          <SignOut />
        </div>
      </aside>
      <main className="min-w-0 flex-1 bg-mist/40 p-4 sm:p-6 lg:p-8">
        <div className="mx-auto w-full max-w-7xl">{children}</div>
      </main>
    </div>
  );
}
