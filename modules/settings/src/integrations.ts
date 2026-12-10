import { eq, integrations, type TenantTx } from "@tecler/db";
import { getProvider, INTEGRATIONS } from "@tecler/payments";
import { decryptJson, encryptJson, mask } from "./secrets";
import { audit } from "./server";

export interface IntegrationView {
  provider: string;
  enabled: boolean;
  config: Record<string, string>;
  /** Secret fields that are set, masked. */
  secretsSet: Record<string, string>;
  lastTestOk: boolean | null;
  lastTestMessage: string | null;
  lastTestedAt: Date | null;
}

/** Every integration with its saved settings. Secrets come back masked, never in full. */
export async function listIntegrations(tx: TenantTx): Promise<IntegrationView[]> {
  const rows = await tx.select().from(integrations);
  return INTEGRATIONS.map((p) => {
    const r = rows.find((x) => x.provider === p.id);
    const secrets = r?.secrets ? safeDecrypt(r.secrets) : {};
    return {
      provider: p.id,
      enabled: r?.enabled ?? false,
      config: r?.config ?? {},
      secretsSet: Object.fromEntries(Object.entries(secrets).filter(([, v]) => v).map(([k, v]) => [k, mask(v)])),
      lastTestOk: r?.lastTestOk ?? null,
      lastTestMessage: r?.lastTestMessage ?? null,
      lastTestedAt: r?.lastTestedAt ?? null,
    };
  });
}

function safeDecrypt(s: string): Record<string, string> {
  try {
    return decryptJson(s);
  } catch {
    return {};
  }
}

/** Full values including secrets. Server-side only: payments, eTIMS and the connection test. */
export async function getIntegrationValues(tx: TenantTx, provider: string): Promise<{ enabled: boolean; values: Record<string, string> } | null> {
  const [r] = await tx.select().from(integrations).where(eq(integrations.provider, provider)).limit(1);
  if (!r) return null;
  return { enabled: r.enabled, values: { ...r.config, ...(r.secrets ? safeDecrypt(r.secrets) : {}) } };
}

/**
 * Save settings for one integration. Blank secret fields keep the stored value,
 * so the owner never has to re-type keys to change one setting.
 */
export async function saveIntegration(tx: TenantTx, orgId: string, actorId: string, provider: string, input: Record<string, string>, enabled: boolean) {
  const p = getProvider(provider);
  if (!p || p.status === "coming_soon") throw new Error("Unknown integration");
  const existing = await getIntegrationValues(tx, provider);
  const config: Record<string, string> = {};
  const secrets: Record<string, string> = {};
  for (const f of p.fields) {
    const v = (input[f.key] ?? "").trim();
    if (f.type === "secret") secrets[f.key] = v || existing?.values[f.key] || "";
    else config[f.key] = v;
  }
  const missing = p.fields.filter((f) => f.required && !(f.type === "secret" ? secrets[f.key] : config[f.key]));
  if (enabled && missing.length) throw new Error(`Fill in: ${missing.map((f) => f.label).join(", ")}`);

  const values = { orgId, provider, enabled, config, secrets: encryptJson(secrets), updatedBy: actorId, updatedAt: new Date() };
  await tx.insert(integrations).values(values).onConflictDoUpdate({ target: [integrations.orgId, integrations.provider], set: values });
  await audit(tx, { orgId, userId: actorId, action: enabled ? "integration.enabled" : "integration.saved", entity: "integration", entityId: provider, data: { config, secretsChanged: p.fields.filter((f) => f.type === "secret" && input[f.key]?.trim()).map((f) => f.key) } });
}

export async function recordTest(tx: TenantTx, orgId: string, actorId: string, provider: string, ok: boolean, message: string) {
  await tx
    .update(integrations)
    .set({ lastTestOk: ok, lastTestMessage: message, lastTestedAt: new Date() })
    .where(eq(integrations.provider, provider));
  await audit(tx, { orgId, userId: actorId, action: "integration.tested", entity: "integration", entityId: provider, data: { ok, message } });
}
