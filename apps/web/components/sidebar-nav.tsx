"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Boxes, LayoutDashboard, Network, Package, Plug, Receipt, ScrollText, ShoppingCart, Users, type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

const icons: Record<string, LucideIcon> = { LayoutDashboard, ShoppingCart, Receipt, Package, Boxes, Users, Network, Plug, ScrollText };

export interface NavGroup {
  label: string;
  items: { label: string; href: string; icon: string }[];
}

export function SidebarNav({ groups }: { groups: NavGroup[] }) {
  const path = usePathname();
  const isActive = (href: string) => (href === "/app" ? path === "/app" : path.startsWith(href));
  return (
    <nav aria-label="Main" className="flex flex-col gap-5">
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
