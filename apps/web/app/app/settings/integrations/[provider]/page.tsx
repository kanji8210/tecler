import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { getDb, withTenant } from "@tecler/db";
import { getProvider } from "@tecler/payments";
import { listIntegrations } from "@tecler/module-settings/integrations";
import { Card } from "@/components/ui/card";
import { requirePermission } from "@/lib/session";
import { saveIntegrationAction, testIntegrationAction } from "../../actions";
import { IntegrationForm } from "./integration-form";

export const dynamic = "force-dynamic";

const STEPS: Record<string, string[]> = {
  mpesa_daraja: [
    "Sign in to the Safaricom Daraja portal and create an app with Lipa na M-Pesa Online.",
    "Copy the consumer key and consumer secret from the app.",
    "Ask Safaricom for your Lipa na M-Pesa passkey (sandbox has a test one).",
    "Paste them here, save, then press Test connection.",
  ],
  pesapal: ["Open a Pesapal merchant account.", "In the Pesapal dashboard, copy your consumer key and secret.", "Paste them here, save, then press Test connection."],
  card_terminal: ["Enter your bank's details for your card machine.", "At the till, choose Card and type the approval code from the slip."],
  kra_etims: [
    "On the KRA eTIMS portal, sign up under your business PIN and choose OSCU through a third-party integrator: TECLER.",
    "When KRA approves, enter your PIN, branch ID and device serial here.",
    "TECLER initialises your till with KRA and fills in the communication key.",
  ],
  africastalking: ["Create an Africa's Talking account and an app.", "Copy the username and API key, then save and test."],
};

export default async function IntegrationPage({ params }: { params: Promise<{ provider: string }> }) {
  const shop = await requirePermission("settings.integrations");
  const { provider } = await params;
  const p = getProvider(provider);
  if (!p || p.status === "coming_soon") notFound();
  const saved = (await withTenant(getDb(), shop.orgId, (tx) => listIntegrations(tx))).find((s) => s.provider === provider)!;

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <Link href="/app/settings/integrations" className="text-sm text-teal underline">← Integrations</Link>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold">{p.name}</h1>
          <p className="max-w-2xl text-sm text-muted">{p.summary}</p>
        </div>
        <a href={p.signupUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-teal underline">Get your keys <ExternalLink size={14} aria-hidden="true" /></a>
      </header>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <IntegrationForm
            fields={p.fields}
            config={saved.config}
            secretsSet={saved.secretsSet}
            enabled={saved.enabled}
            testable={p.testable}
            save={saveIntegrationAction.bind(null, provider)}
            test={testIntegrationAction.bind(null, provider)}
          />
        </Card>
        <Card className="flex flex-col gap-3">
          <h2 className="font-display text-lg font-bold">How to connect</h2>
          <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm">{(STEPS[provider] ?? []).map((s) => <li key={s}>{s}</li>)}</ol>
          {saved.lastTestedAt && (
            <p className={saved.lastTestOk ? "text-sm text-teal" : "text-sm text-red-700"}>
              Last test {saved.lastTestedAt.toLocaleString("en-KE", { timeZone: "Africa/Nairobi", dateStyle: "medium", timeStyle: "short" })}: {saved.lastTestMessage}
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}
