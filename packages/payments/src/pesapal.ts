/**
 * Pesapal API 3.0: one hosted payment page for cards, M-Pesa and Airtel Money.
 * The till opens the page, the customer pays, and we confirm with GetTransactionStatus.
 */
import { PaymentError } from "./daraja";

export type PesapalEnv = "sandbox" | "production";
export const PESAPAL_URL: Record<PesapalEnv, string> = { sandbox: "https://cybqa.pesapal.com/pesapalv3", production: "https://pay.pesapal.com/v3" };

export interface PesapalConfig { environment: PesapalEnv; consumerKey: string; consumerSecret: string; ipnId?: string }

export function pesapalConfig(values: Record<string, string>): PesapalConfig {
  return {
    environment: values.environment === "production" ? "production" : "sandbox",
    consumerKey: values.consumerKey ?? "",
    consumerSecret: values.consumerSecret ?? "",
    ipnId: values.ipnId || undefined,
  };
}

const json = { "Content-Type": "application/json", Accept: "application/json" };

export async function pesapalToken(cfg: PesapalConfig, fetchImpl: typeof fetch = fetch): Promise<string> {
  const res = await fetchImpl(`${PESAPAL_URL[cfg.environment]}/api/Auth/RequestToken`, {
    method: "POST", headers: json, body: JSON.stringify({ consumer_key: cfg.consumerKey, consumer_secret: cfg.consumerSecret }),
  });
  const body = (await res.json().catch(() => ({}))) as { token?: string; error?: { message?: string } };
  if (!body.token) throw new PaymentError(body.error?.message ?? `Pesapal refused the keys (HTTP ${res.status}).`);
  return body.token;
}

/** Register where Pesapal sends payment notifications. Returns the IPN id to store. */
export async function registerIpn(cfg: PesapalConfig, url: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const token = await pesapalToken(cfg, fetchImpl);
  const res = await fetchImpl(`${PESAPAL_URL[cfg.environment]}/api/URLSetup/RegisterIPN`, {
    method: "POST", headers: { ...json, Authorization: `Bearer ${token}` }, body: JSON.stringify({ url, ipn_notification_type: "GET" }),
  });
  const body = (await res.json().catch(() => ({}))) as { ipn_id?: string; error?: { message?: string } };
  if (!body.ipn_id) throw new PaymentError(body.error?.message ?? "Pesapal did not register the notification URL.");
  return body.ipn_id;
}

export interface PesapalOrder {
  /** Our unique reference (the payment request id). */
  id: string;
  amount: number;
  description: string;
  callbackUrl: string;
  phone?: string;
  email?: string;
}

export async function submitOrder(cfg: PesapalConfig, order: PesapalOrder, fetchImpl: typeof fetch = fetch) {
  if (!cfg.ipnId) throw new PaymentError("Pesapal notifications are not set up yet.");
  if (!order.phone && !order.email) throw new PaymentError("Pesapal needs the customer's phone number or email.");
  const token = await pesapalToken(cfg, fetchImpl);
  const res = await fetchImpl(`${PESAPAL_URL[cfg.environment]}/api/Transactions/SubmitOrderRequest`, {
    method: "POST",
    headers: { ...json, Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      id: order.id,
      currency: "KES",
      amount: Math.round(order.amount * 100) / 100,
      description: order.description.slice(0, 100),
      callback_url: order.callbackUrl,
      notification_id: cfg.ipnId,
      billing_address: { phone_number: order.phone ?? "", email_address: order.email ?? "", country_code: "KE" },
    }),
  });
  const body = (await res.json().catch(() => ({}))) as { order_tracking_id?: string; redirect_url?: string; error?: { message?: string } | null };
  if (!body.order_tracking_id || !body.redirect_url) throw new PaymentError(body.error?.message ?? `Pesapal did not accept the order (HTTP ${res.status}).`);
  return { orderTrackingId: body.order_tracking_id, redirectUrl: body.redirect_url };
}

export type PesapalOutcome =
  | { status: "pending" }
  | { status: "succeeded"; receipt?: string; method: "card" | "mpesa"; amount: number; message: string }
  | { status: "failed" | "cancelled"; message: string };

export async function transactionStatus(cfg: PesapalConfig, orderTrackingId: string, fetchImpl: typeof fetch = fetch): Promise<PesapalOutcome> {
  const token = await pesapalToken(cfg, fetchImpl);
  const res = await fetchImpl(`${PESAPAL_URL[cfg.environment]}/api/Transactions/GetTransactionStatus?orderTrackingId=${encodeURIComponent(orderTrackingId)}`, {
    headers: { ...json, Authorization: `Bearer ${token}` },
  });
  const b = (await res.json().catch(() => ({}))) as { status_code?: number; payment_status_description?: string; confirmation_code?: string; payment_method?: string; amount?: number };
  // 1 completed, 2 failed, 3 reversed, 0 invalid (not paid yet).
  if (b.status_code === 1) {
    const m = (b.payment_method ?? "").toLowerCase();
    return { status: "succeeded", receipt: b.confirmation_code, method: m.includes("mpesa") || m.includes("m-pesa") ? "mpesa" : "card", amount: Number(b.amount ?? 0), message: b.payment_method ?? "Paid" };
  }
  if (b.status_code === 2) return { status: "failed", message: b.payment_status_description ?? "Payment failed." };
  if (b.status_code === 3) return { status: "cancelled", message: "The payment was reversed." };
  return { status: "pending" };
}
