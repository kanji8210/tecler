import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import type { SaleRow } from "@/lib/role-dashboards";
import type { ShopContext } from "@/lib/session";
import { cn, kes } from "@/lib/utils";

export const METHOD_LABEL: Record<string, string> = { cash: "Cash", mpesa: "M-Pesa", card: "Card", credit: "Credit" };
export const METHOD_COLOR: Record<string, string> = { mpesa: "bg-teal", cash: "bg-amber", card: "bg-teal-deep", credit: "bg-muted" };
export const ETIMS_LABEL: Record<string, string> = { pending: "Waiting for KRA", signed: "Signed by KRA", rejected: "Rejected by KRA", not_required: "Not required" };

export interface QuickAction { label: string; href: string; icon: LucideIcon; primary?: boolean }

export function Greeting({ shop, subtitle, actions, denied }: { shop: ShopContext; subtitle?: string; actions: QuickAction[]; denied?: boolean }) {
  const hour = Number(new Date().toLocaleString("en-KE", { hour: "numeric", hour12: false, timeZone: "Africa/Nairobi" }));
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  return (
    <>
      {denied && <p role="alert" className="rounded-lg border border-amber bg-amber/10 p-3 text-sm">You don&apos;t have access to that page. Ask the owner if you need it.</p>}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted">
            {new Date().toLocaleDateString("en-KE", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Nairobi" })} ·{" "}
            {shop.branches.length === 1 ? shop.branches[0]!.name : `${shop.branches.length} branches`}
            {subtitle ? ` · ${subtitle}` : ""}
          </p>
          <h1 className="font-display text-3xl font-bold">{greeting}, {shop.userName.split(" ")[0]}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {actions.map((a) => (
            <Link key={a.href} href={a.href} className={cn("inline-flex min-h-11 items-center gap-2 rounded-lg px-4 text-sm font-semibold", a.primary ? "bg-teal text-white hover:bg-teal-deep" : "border border-line bg-white hover:bg-mist")}>
              <a.icon size={16} aria-hidden="true" /> {a.label}
            </Link>
          ))}
        </div>
      </header>
    </>
  );
}

export function Stat({ label, value, note, tone, href }: { label: string; value: string; note?: ReactNode; tone?: "warn" | "bad"; href?: string }) {
  const body = (
    <>
      <p className="text-sm text-muted">{label}</p>
      <p className={cn("mt-1 font-display text-3xl font-bold tabular-nums", tone === "bad" && "text-red-700")}>{value}</p>
      {note && <p className="mt-1 text-sm text-muted">{note}</p>}
    </>
  );
  const cls = cn("rounded-2xl border bg-white p-5", tone === "warn" ? "border-amber" : tone === "bad" ? "border-red-300" : "border-line");
  return href ? <Link href={href} className={cn(cls, "block hover:border-teal")}>{body}</Link> : <div className={cls}>{body}</div>;
}

export function Panel({ title, link, children, className }: { title: string; link?: { href: string; label: string }; children: ReactNode; className?: string }) {
  return (
    <Card className={cn("p-0", className)}>
      <div className="flex items-center justify-between p-5 pb-3">
        <h2 className="font-display text-lg font-bold">{title}</h2>
        {link && <Link href={link.href} className="text-sm text-teal underline">{link.label}</Link>}
      </div>
      {children}
    </Card>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="px-5 pb-5 text-sm text-muted">{children}</p>;
}

export function SaleList({ sales, showCashier, empty }: { sales: SaleRow[]; showCashier?: boolean; empty: string }) {
  if (sales.length === 0) return <Empty>{empty}</Empty>;
  return (
    <ul>
      {sales.map((r) => (
        <li key={r.id} className="flex items-center justify-between gap-3 border-t border-line px-5 py-3 text-sm">
          <span className="min-w-0">
            <span className="font-medium">{r.soldAt.toLocaleTimeString("en-KE", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" })}</span>
            <span className="text-muted">
              {" · "}{METHOD_LABEL[r.method ?? ""] ?? "—"} · {r.items} item{r.items === 1 ? "" : "s"}
              {showCashier && r.cashier ? ` · ${r.cashier}` : ""}
              {r.etimsStatus !== "signed" ? ` · ${ETIMS_LABEL[r.etimsStatus] ?? r.etimsStatus}` : ""}
            </span>
          </span>
          <span className={cn("shrink-0 font-semibold tabular-nums", r.status === "credit_note" && "text-red-700")}>{r.status === "credit_note" ? "−" : ""}{kes(r.total)}</span>
        </li>
      ))}
    </ul>
  );
}

export function PaymentMix({ mix }: { mix: { method: string; amount: number; count?: number }[] }) {
  const total = mix.reduce((a, m) => a + Math.max(0, m.amount), 0);
  if (total === 0) return <p className="mt-4 text-sm text-muted">No payments yet.</p>;
  return (
    <div className="mt-4 flex flex-col gap-4">
      <div className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-mist" aria-hidden="true">
        {mix.map((m) => <div key={m.method} className={METHOD_COLOR[m.method] ?? "bg-muted"} style={{ width: `${(Math.max(0, m.amount) / total) * 100}%` }} />)}
      </div>
      <ul className="flex flex-col gap-2 text-sm">
        {mix.map((m) => (
          <li key={m.method} className="flex items-center justify-between">
            <span className="flex items-center gap-2">
              <span aria-hidden="true" className={cn("size-2.5 rounded-full", METHOD_COLOR[m.method] ?? "bg-muted")} />
              {METHOD_LABEL[m.method] ?? m.method}{m.count != null && <span className="text-muted">({m.count})</span>}
            </span>
            <span><span className="font-semibold tabular-nums">{kes(m.amount)}</span> <span className="text-muted">{Math.round((Math.max(0, m.amount) / total) * 100)}%</span></span>
          </li>
        ))}
      </ul>
    </div>
  );
}
