import Link from "next/link";
import type { ReactNode } from "react";
import { Boxes, LayoutDashboard, Package, Receipt, ShoppingCart, type LucideIcon } from "lucide-react";
import { Wordmark } from "@/components/wordmark";
import { registry } from "@/lib/modules";
import { requireShop } from "@/lib/session";

const icons: Record<string, LucideIcon> = { LayoutDashboard, ShoppingCart, Receipt, Package, Boxes };

export default async function BackOfficeLayout({ children }: { children: ReactNode }) {
  const shop = await requireShop();
  const nav = registry.nav(shop.plan, ["dashboard", ...shop.enabledModules], shop.role);

  return (
    <div className="flex min-h-dvh flex-wrap">
      <aside className="flex w-full flex-col gap-6 bg-teal-deep p-5 text-white md:w-60">
        <Link href="/app"><Wordmark size={24} light /></Link>
        <nav aria-label="Main" className="flex flex-row flex-wrap gap-1 md:flex-col">
          {nav.map((n) => {
            const Icon = icons[n.icon] ?? Package;
            return (
              <Link key={n.href} href={n.href} className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium hover:bg-white/10">
                <Icon size={18} aria-hidden="true" />
                {n.label}
              </Link>
            );
          })}
        </nav>
        <p className="mt-auto hidden text-xs text-white/70 md:block">Signed in as {shop.userName} · {shop.role}</p>
      </aside>
      <main className="min-w-0 flex-[999_1_560px] p-6">{children}</main>
    </div>
  );
}
