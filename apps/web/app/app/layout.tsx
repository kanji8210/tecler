import Link from "next/link";
import type { ReactNode } from "react";
import { ROLE_PRESETS } from "@tecler/platform";
import { Wordmark } from "@/components/wordmark";
import { SidebarNav, type NavGroup } from "@/components/sidebar-nav";
import { SignOut } from "@/components/sign-out";
import { BillingBanner } from "@/components/billing-banner";
import { VerifyEmailBanner } from "@/components/verify-email-banner";
import { ActingBanner, RoleSwitch } from "@/components/role-switch";
import { isSuperAdmin } from "@/lib/admin";
import { registry } from "@/lib/modules";
import { requireShop } from "@/lib/session";

const GROUP_LABEL: Record<string, string> = { dashboard: "Overview", pos: "Sell", inventory: "Stock", procurement: "Buying", crm: "Customers", analytics: "Insights", settings: "Settings" };

export default async function BackOfficeLayout({ children }: { children: ReactNode }) {
  const shop = await requireShop();
  const groups: NavGroup[] = registry
    .active(shop.plan, shop.enabledModules)
    .map((m) => ({
      label: GROUP_LABEL[m.id] ?? m.name,
      items: registry.nav(shop.plan, [m.id, ...shop.enabledModules], shop.access).filter((n) => m.nav.some((x) => x.href === n.href)),
    }))
    .filter((g) => g.items.length > 0);
  const initials = shop.userName.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();

  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <aside className="flex w-full flex-col gap-6 bg-teal-deep p-4 text-white md:sticky md:top-0 md:h-dvh md:w-64 md:overflow-y-auto">
        <div className="flex flex-col gap-1 px-3 pt-2">
          <Link href="/app" aria-label="TECLER dashboard"><Wordmark size={24} light /></Link>
          <p className="truncate text-sm text-white/70">{shop.shopName}</p>
        </div>
        <SidebarNav groups={groups} />
        <div className="mt-auto flex flex-col gap-2 border-t border-white/10 pt-4">
          {isSuperAdmin({ email: shop.userEmail, emailVerified: shop.emailVerified }) && (
            <Link href="/admin" className="mx-3 rounded-lg bg-amber px-3 py-2 text-center text-sm font-semibold text-teal-deep hover:brightness-95">Platform admin</Link>
          )}
          <div className="flex items-center gap-3 px-3">
            <span aria-hidden="true" className="grid size-9 place-items-center rounded-full bg-amber font-semibold text-teal-deep">{initials}</span>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{shop.userName}</p>
              <p className="text-xs text-white/60">{ROLE_PRESETS[shop.realRole].label}</p>
            </div>
          </div>
          <RoleSwitch realRole={shop.realRole} actingAs={shop.actingAs} />
          <SignOut />
        </div>
      </aside>
      <main className="min-w-0 flex-1 bg-mist/40 p-4 sm:p-6 lg:p-8">
        {shop.actingAs && <ActingBanner realRole={shop.realRole} actingAs={shop.actingAs} />}
        {shop.realRole === "owner" && <BillingBanner state={shop.billing} />}
        {shop.realRole === "owner" && !shop.emailVerified && <VerifyEmailBanner email={shop.userEmail} />}
        {children}
      </main>
    </div>
  );
}
