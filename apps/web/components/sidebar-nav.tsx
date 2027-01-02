"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Banknote, Boxes, Clock, FileUp, ChartColumn, ClipboardList, Tags, Contact, FileText, HandCoins, LayoutDashboard, MapPin, MonitorSmartphone, PackageCheck, PackageX, Store, Truck, Undo2, Network, Package, Plug, Receipt, Scale, ScrollText, ShoppingBasket, ShoppingCart, Users, type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

const icons: Record<string, LucideIcon> = { MapPin, MonitorSmartphone, Banknote, Clock, FileUp, Scale, ClipboardList, Tags, Contact, FileText, HandCoins, PackageCheck, PackageX, Store, Truck, Undo2, ChartColumn, ShoppingBasket, LayoutDashboard, ShoppingCart, Receipt, Package, Boxes, Users, Network, Plug, ScrollText };

export interface NavGroup {
  label: string;
  items: { label: string; href: string; icon: string }[];
}

/** `home` only lights up on its own page, not on every page under it. */
export function SidebarNav({ groups, home = "/app", label = "Main" }: { groups: NavGroup[]; home?: string; label?: string }) {
  const path = usePathname();
  const matches = (href: string) => (href === home ? path === home : path === href || path.startsWith(`${href}/`));
  // The most specific matching item wins, so /app/analytics/reorder lights up Reorder only.
  const best = groups.flatMap((g) => g.items.map((i) => i.href)).filter(matches).sort((a, b) => b.length - a.length)[0];
  const isActive = (href: string) => href === best;
  return (
    <nav aria-label={label} className="flex flex-col gap-5">
      {groups.map((g) => (
        <div key={g.label} className="flex flex-col gap-1">
          <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-white/50">{g.label}</p>
          {g.items.map((n) => {
            const Icon = icons[n.icon] ?? Package;
            const active = isActive(n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium text-white/85 hover:bg-white/10",
                  active && "bg-white/15 text-white",
                )}
              >
                <Icon size={18} aria-hidden="true" />
                {n.label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
