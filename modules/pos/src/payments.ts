/**
 * Payments the customer completes away from the till: an M-Pesa prompt on their phone
 * (Daraja STK push) or a Pesapal payment page (card, M-Pesa, Airtel Money).
 * The till creates a request, then polls it until it succeeds, fails or is cancelled.
 * Callbacks from Safaricom and Pesapal update it too, but polling the provider works
 * without them, so it also works on a laptop with no public URL.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { and, eq, integrations, paymentRequests, sql, type TenantTx } from "@tecler/db";
import {
  darajaConfig, parseStkCallback, PaymentError, pesapalConfig, registerIpn, stkPush, stkQuery, submitOrder, transactionStatus,
} from "@tecler/payments";
import { getIntegrationValues } from "@tecler/module-settings/integrations";
import { secretsKey } from "@tecler/module-settings/secrets";
import { z } from "zod";

export const PAYMENT_PROVIDERS = ["mpesa_daraja", "pesapal"] as const;
export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number];

export const startPaymentInput = z.object({
  requestId: z.string().uuid(),
  branchId: z.string().uuid(),
  provider: z.enum(PAYMENT_PROVIDERS),
  amount: z.number().positive().max(1_000_000),
  phone: z.string().max(20).optional().nullable(),
  email: z.string().email().optional().nullable(),
  /** Shown on the prompt, e.g. the shop name. */
  reference: z.string().max(40).default("TECLER"),
});
export type StartPaymentInput = z.infer<typeof startPaymentInput>;

export interface PaymentView {
  id: string;
  provider: string;
  method: string;
  amount: number;
  status: "pending" | "succeeded" | "failed" | "cancelled";
  receipt: string | null;
  message: string | null;
  redirectUrl: string | null;
}

/** Signs callback URLs so nobody else can mark a payment as paid. */
export function callbackToken(...parts: string[]): string {
  return createHmac("sha256", secretsKey()).update(`tecler-payments:${parts.join(":")}`).digest("hex").slice(0, 32);
}

export function checkToken(token: string | null, ...parts: string[]): boolean {
  if (!token) return false;
  const want = Buffer.from(callbackToken(...parts));
  const got = Buffer.from(token);
  return got.length === want.length && timingSafeEqual(got, want);
}

function view(r: typeof paymentRequests.$inferSelect): PaymentView {
  return {
    id: r.id, provider: r.provider, method: r.method, amount: Number(r.amount), status: r.status as PaymentView["status"],
    receipt: r.receipt, message: r.message, redirectUrl: r.status === "pending" ? r.redirectUrl : null,
  };
}

/** Which prompt-style payments this shop can take, for the till. */
export async function paymentOptions(tx: TenantTx) {
  const ok = async (provider: PaymentProvider, keys: string[]) => {
    const i = await getIntegrationValues(tx, provider);
    return Boolean(i?.enabled && keys.every((k) => i.values[k]));
  };
  const card = await getIntegrationValues(tx, "card_terminal");
  return {
    mpesaPrompt: await ok("mpesa_daraja", ["shortcode", "consumerKey", "consumerSecret", "passkey"]),
    pesapal: await ok("pesapal", ["consumerKey", "consumerSecret"]),
    cardTerminal: Boolean(card?.enabled),
  };
}

async function setStatus(tx: TenantTx, id: string, patch: Partial<typeof paymentRequests.$inferInsert>) {
  const [r] = await tx.update(paymentRequests).set({ ...patch, updatedAt: new Date() }).where(eq(paymentRequests.id, id)).returning();
  return r!;
}

/** Start an M-Pesa prompt or a Pesapal payment. Safe to call twice with the same request id. */
export async function startPayment(
  tx: TenantTx, orgId: string, userId: string, raw: StartPaymentInput, baseUrl: string, fetchImpl: typeof fetch = fetch,
): Promise<PaymentView> {
  const input = startPaymentInput.parse(raw);
  const [existing] = await tx.select().from(paymentRequests).where(eq(paymentRequests.id, input.requestId)).limit(1);
  if (existing) return view(existing);

  const integration = await getIntegrationValues(tx, input.provider);
  const [row] = await tx.insert(paymentRequests).values({
    id: input.requestId, orgId, branchId: input.branchId, provider: input.provider,
    method: input.provider === "mpesa_daraja" ? "mpesa" : "card",
    amount: input.amount.toFixed(2), phone: input.phone ?? null, createdBy: userId,
  }).returning();
  if (!integration?.enabled) {
    return view(await setStatus(tx, row!.id, { status: "failed", message: "This payment method is not switched on in Settings > Integrations." }));
  }

  try {
    if (input.provider === "mpesa_daraja") {
      const cfg = darajaConfig(integration.values);
      const r = await stkPush(cfg, {
        phone: input.phone ?? "", amount: input.amount, reference: input.reference, description: "Payment",
        callbackUrl: `${baseUrl}/api/payments/mpesa/callback/${orgId}/${row!.id}?t=${callbackToken(orgId, row!.id)}`,
      }, fetchImpl);
      return view(await setStatus(tx, row!.id, { providerRef: r.checkoutRequestId, phone: r.phone, amount: r.amount.toFixed(2), message: "Prompt sent. Ask the customer to enter their M-Pesa PIN." }));
    }
    const cfg = pesapalConfig(integration.values);
    if (!cfg.ipnId) {
      cfg.ipnId = await registerIpn(cfg, `${baseUrl}/api/payments/pesapal/ipn/${orgId}?t=${callbackToken(orgId, "pesapal-ipn")}`, fetchImpl);
      await tx.update(integrations)
        .set({ config: sql`${integrations.config} || ${JSON.stringify({ ipnId: cfg.ipnId })}::jsonb` })
        .where(eq(integrations.provider, "pesapal"));
    }
    const o = await submitOrder(cfg, {
      id: row!.id, amount: input.amount, description: `${input.reference} sale`.slice(0, 100),
      callbackUrl: `${baseUrl}/till/paid?request=${row!.id}`, phone: input.phone ?? undefined, email: input.email ?? undefined,
    }, fetchImpl);
    return view(await setStatus(tx, row!.id, { providerRef: o.orderTrackingId, redirectUrl: o.redirectUrl, message: "Waiting for the customer to pay on the Pesapal page." }));
  } catch (e) {
    const message = e instanceof PaymentError ? e.message : "Could not reach the payment provider. Check the internet connection.";
    return view(await setStatus(tx, row!.id, { status: "failed", message }));
  }
}

/**
 * Current state of a request. When it is still pending, ask the provider directly
 * (at most every few seconds), so the till never depends on callbacks arriving.
 */
export async function checkPayment(tx: TenantTx, id: string, fetchImpl: typeof fetch = fetch): Promise<PaymentView | null> {
  const [r] = await tx.select().from(paymentRequests).where(eq(paymentRequests.id, id)).limit(1);
  if (!r) return null;
  if (r.status !== "pending" || !r.providerRef) return view(r);
  if (Date.now() - r.updatedAt.getTime() < 4000) return view(r);

  const integration = await getIntegrationValues(tx, r.provider);
  if (!integration) return view(r);
  try {
    if (r.provider === "mpesa_daraja") {
      const o = await stkQuery(darajaConfig(integration.values), r.providerRef, fetchImpl);
      if (o.status === "pending") return view(await setStatus(tx, r.id, {}));
      return view(await setStatus(tx, r.id, { status: o.status, message: o.message }));
    }
    const o = await transactionStatus(pesapalConfig(integration.values), r.providerRef, fetchImpl);
    if (o.status === "pending") {
      // Give up on a Pesapal page nobody paid within 15 minutes.
      if (Date.now() - r.createdAt.getTime() > 15 * 60_000) return view(await setStatus(tx, r.id, { status: "cancelled", message: "The payment page expired." }));
      return view(await setStatus(tx, r.id, {}));
    }
    if (o.status === "succeeded") return view(await setStatus(tx, r.id, { status: "succeeded", receipt: o.receipt ?? null, method: o.method, message: o.message }));
    return view(await setStatus(tx, r.id, { status: o.status, message: o.message }));
  } catch {
    return view(await setStatus(tx, r.id, {}));
  }
}

/** The till gave up on a pending request (customer changed their mind). */
export async function cancelPayment(tx: TenantTx, id: string) {
  const [r] = await tx.update(paymentRequests)
    .set({ status: "cancelled", message: "Cancelled at the till.", updatedAt: new Date() })
    .where(and(eq(paymentRequests.id, id), eq(paymentRequests.status, "pending"))).returning();
  return r ? view(r) : null;
}

/** Safaricom's STK callback. Only accepted for the request it was issued for. */
export async function applyMpesaCallback(tx: TenantTx, id: string, body: unknown): Promise<boolean> {
  const cb = parseStkCallback(body);
  if (!cb) return false;
  const [r] = await tx.select().from(paymentRequests).where(eq(paymentRequests.id, id)).limit(1);
  if (!r || r.providerRef !== cb.checkoutRequestId || r.status !== "pending" || cb.status === "pending") return false;
  if (cb.status === "succeeded" && cb.amount != null && cb.amount + 0.005 < Number(r.amount)) {
    await setStatus(tx, id, { status: "failed", message: `Paid ${cb.amount}, less than ${r.amount}.` });
    return true;
  }
  await setStatus(tx, id, cb.status === "succeeded"
    ? { status: "succeeded", receipt: cb.receipt ?? null, message: "Paid" }
    : { status: cb.status, message: cb.message });
  return true;
}

/** Pesapal's IPN only says "something changed": confirm with the provider before trusting it. */
export async function applyPesapalIpn(tx: TenantTx, orderTrackingId: string, fetchImpl: typeof fetch = fetch) {
  const [r] = await tx.select().from(paymentRequests).where(eq(paymentRequests.providerRef, orderTrackingId)).limit(1);
  if (!r) return null;
  await tx.update(paymentRequests).set({ updatedAt: new Date(0) }).where(eq(paymentRequests.id, r.id));
  return checkPayment(tx, r.id, fetchImpl);
}

/** Link the requests a sale was paid with to the sale, and report any that weren't confirmed. */
export async function linkRequestsToSale(tx: TenantTx, saleId: string, requestIds: string[]): Promise<string[]> {
  const warnings: string[] = [];
  for (const id of requestIds) {
    const [r] = await tx.update(paymentRequests).set({ saleId, updatedAt: new Date() }).where(eq(paymentRequests.id, id)).returning();
    if (!r) warnings.push(`Payment ${id} was not found`);
    else if (r.status !== "succeeded") warnings.push(`Payment ${id} is ${r.status}, not confirmed`);
  }
  return warnings;
}
