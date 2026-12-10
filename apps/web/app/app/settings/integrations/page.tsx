import Link from "next/link";
import { CreditCard, Landmark, MessageSquare, Smartphone, type LucideIcon } from "lucide-react";
import { getDb, withTenant } from "@tecler/db";
import { INTEGRATIONS, type IntegrationCategory } from "@tecler/payments";
import { listIntegrations } from "@tecler/module-settings/integrations";
import { Card } from "@/components/ui/card";
import { requirePermission } from "@/lib/session";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const CATEGORY: Record<IntegrationCategory, string> = { payments: "Payments", tax: "Tax", messaging: "Messages" };
const ICON: Record<string, LucideIcon> = { mpesa_daraja: Smartphone, pesapal: CreditCard, card_terminal: CreditCard, airtel_money: Smartphone, kra_etims: Landmark, africastalking: MessageSquare, whatsapp: MessageSquare };

export default async function Integrations() {
  const shop = await requirePermission("settings.integrations");
  const saved = await withTenant(getDb(), shop.orgId, (tx) => listIntegrations(tx));
  const state = (id: string) => saved.find((s) => s.provider === id);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8">
      <header>
        <h1 className="font-display text-3xl font-bold">Integrations</h1>
        <p className="text-sm text-muted">Connect your own M-Pesa, card and KRA accounts. Money goes straight to you; TECLER never holds it. Keys are stored encrypted.</p>
      </header>
      {(Object.keys(CATEGORY) as IntegrationCategory[]).map((cat) => (
        <section key={cat} className="flex flex-col gap-3">
          <h2 className="font-display text-lg font-bold">{CATEGORY[cat]}</h2>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {INTEGRATIONS.filter((p) => p.category === cat).map((p) => {
              const s = state(p.id);
              const soon = p.status === "coming_soon";
              const Icon = ICON[p.id] ?? CreditCard;
              const badge = soon ? ["Coming soon", "bg-line text-muted"] : s?.enabled ? (s.lastTestOk === false ? ["Check keys", "bg-red-100 text-red-800"] : ["Connected", "bg-teal/10 text-teal-deep"]) : ["Not connected", "bg-amber/20 text-teal-deep"];
              const body = (
                <Card className={cn("flex h-full flex-col gap-3 p-5", !soon && "transition hover:border-teal hover:shadow-sm")}>
                  <div className="flex items-start justify-between gap-3">
                    <span className="grid size-10 place-items-center rounded-lg bg-mist text-teal-deep"><Icon size={20} aria-hidden="true" /></span>
                    <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", badge[1])}>{badge[0]}</span>
                  </div>
                  <h3 className="font-semibold">{p.name}</h3>
                  <p className="text-sm text-muted">{p.summary}</p>
                </Card>
              );
              return soon ? <div key={p.id} aria-disabled="true" className="opacity-70">{body}</div> : <Link key={p.id} href={`/app/settings/integrations/${p.id}`}>{body}</Link>;
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
