/**
 * Safaricom Daraja M-Pesa Express (STK push): sends a payment prompt to the customer's
 * phone. Each shop uses its own Daraja app and till or paybill.
 */
export type DarajaEnv = "sandbox" | "production";
export const DARAJA_URL: Record<DarajaEnv, string> = { sandbox: "https://sandbox.safaricom.co.ke", production: "https://api.safaricom.co.ke" };

export interface DarajaConfig {
  environment: DarajaEnv;
  shortcodeType: "till" | "paybill";
  /** Till number (Buy Goods) or paybill number. */
  shortcode: string;
  /** Buy Goods only: the store (head office) number that owns the till. */
  storeNumber?: string;
  consumerKey: string;
  consumerSecret: string;
  passkey: string;
}

export function darajaConfig(values: Record<string, string>): DarajaConfig {
  return {
    environment: values.environment === "production" ? "production" : "sandbox",
    shortcodeType: values.shortcodeType === "paybill" ? "paybill" : "till",
    shortcode: values.shortcode ?? "",
    storeNumber: values.storeNumber || undefined,
    consumerKey: values.consumerKey ?? "",
    consumerSecret: values.consumerSecret ?? "",
    passkey: values.passkey ?? "",
  };
}

/** 0712 345 678, +254712345678, 712345678 → 254712345678. Null when it is not a Kenyan mobile number. */
export function normaliseKenyanPhone(input: string): string | null {
  const d = input.replace(/\D/g, "");
  const m = d.match(/^(?:254|0)?([17]\d{8})$/);
  return m ? `254${m[1]}` : null;
}

/** Daraja timestamps are Kenyan local time, YYYYMMDDHHmmss. */
export function darajaTimestamp(now = new Date()): string {
  const k = new Date(now.getTime() + 3 * 3_600_000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${k.getUTCFullYear()}${p(k.getUTCMonth() + 1)}${p(k.getUTCDate())}${p(k.getUTCHours())}${p(k.getUTCMinutes())}${p(k.getUTCSeconds())}`;
}

/** For Buy Goods the store number signs the request and the till receives the money. */
function parties(cfg: DarajaConfig) {
  const business = cfg.shortcodeType === "till" && cfg.storeNumber ? cfg.storeNumber : cfg.shortcode;
  return { business, partyB: cfg.shortcode, type: cfg.shortcodeType === "till" ? "CustomerBuyGoodsOnline" : "CustomerPayBillOnline" };
}

function password(business: string, passkey: string, timestamp: string) {
  return Buffer.from(`${business}${passkey}${timestamp}`).toString("base64");
}

export async function darajaToken(cfg: DarajaConfig, fetchImpl: typeof fetch = fetch): Promise<string> {
  const basic = Buffer.from(`${cfg.consumerKey}:${cfg.consumerSecret}`).toString("base64");
  const res = await fetchImpl(`${DARAJA_URL[cfg.environment]}/oauth/v1/generate?grant_type=client_credentials`, { headers: { Authorization: `Basic ${basic}` } });
  const body = (await res.json().catch(() => ({}))) as { access_token?: string };
  if (!res.ok || !body.access_token) throw new PaymentError(`Safaricom refused the M-Pesa keys (HTTP ${res.status}).`);
  return body.access_token;
}

export class PaymentError extends Error {}

export interface StkPushRequest {
  phone: string;
  amount: number;
  /** Shown on the customer's prompt, max 12 characters. */
  reference: string;
  description: string;
  callbackUrl: string;
}

export async function stkPush(cfg: DarajaConfig, req: StkPushRequest, fetchImpl: typeof fetch = fetch, now = new Date()) {
  const phone = normaliseKenyanPhone(req.phone);
  if (!phone) throw new PaymentError("Enter a Safaricom number like 0712 345 678.");
  const amount = Math.ceil(req.amount);
  if (amount < 1) throw new PaymentError("M-Pesa amount must be at least Ksh 1.");
  const token = await darajaToken(cfg, fetchImpl);
  const { business, partyB, type } = parties(cfg);
  const timestamp = darajaTimestamp(now);
  const res = await fetchImpl(`${DARAJA_URL[cfg.environment]}/mpesa/stkpush/v1/processrequest`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      BusinessShortCode: business,
      Password: password(business, cfg.passkey, timestamp),
      Timestamp: timestamp,
      TransactionType: type,
      Amount: amount,
      PartyA: phone,
      PartyB: partyB,
      PhoneNumber: phone,
      CallBackURL: req.callbackUrl,
      AccountReference: req.reference.replace(/[^A-Za-z0-9]/g, "").slice(0, 12) || "TECLER",
      TransactionDesc: req.description.slice(0, 13) || "Payment",
    }),
  });
  const body = (await res.json().catch(() => ({}))) as { ResponseCode?: string; CheckoutRequestID?: string; CustomerMessage?: string; errorMessage?: string };
  if (!res.ok || body.ResponseCode !== "0" || !body.CheckoutRequestID) {
    throw new PaymentError(body.errorMessage ?? body.CustomerMessage ?? `M-Pesa did not accept the request (HTTP ${res.status}).`);
  }
  return { checkoutRequestId: body.CheckoutRequestID, phone, amount };
}

export type StkOutcome =
  | { status: "pending" }
  | { status: "succeeded"; receipt?: string; message: string }
  | { status: "failed" | "cancelled"; message: string };

/** Ask Safaricom how a prompt ended. Used when the callback can't reach us (local testing) or is slow. */
export async function stkQuery(cfg: DarajaConfig, checkoutRequestId: string, fetchImpl: typeof fetch = fetch, now = new Date()): Promise<StkOutcome> {
  const token = await darajaToken(cfg, fetchImpl);
  const { business } = parties(cfg);
  const timestamp = darajaTimestamp(now);
  const res = await fetchImpl(`${DARAJA_URL[cfg.environment]}/mpesa/stkpushquery/v1/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ BusinessShortCode: business, Password: password(business, cfg.passkey, timestamp), Timestamp: timestamp, CheckoutRequestID: checkoutRequestId }),
  });
  const body = (await res.json().catch(() => ({}))) as { ResultCode?: string | number; ResultDesc?: string; errorCode?: string; errorMessage?: string };
  // While the customer is still entering their PIN, Daraja answers with an error saying it is being processed.
  if (body.ResultCode === undefined) return { status: "pending" };
  return outcome(Number(body.ResultCode), body.ResultDesc ?? "");
}

function outcome(code: number, desc: string): StkOutcome {
  if (code === 0) return { status: "succeeded", message: desc || "Paid" };
  if (code === 1032) return { status: "cancelled", message: "The customer cancelled the prompt." };
  if (code === 1037) return { status: "failed", message: "The phone could not be reached. Ask the customer to check it is on." };
  if (code === 1) return { status: "failed", message: "Not enough money in the customer's M-Pesa." };
  if (code === 2001) return { status: "failed", message: "Wrong M-Pesa PIN entered." };
  return { status: "failed", message: desc || `M-Pesa failed (code ${code}).` };
}

/** Read Safaricom's callback. Returns null for anything that isn't an STK result. */
export function parseStkCallback(body: unknown): ({ checkoutRequestId: string; amount?: number; phone?: string } & StkOutcome) | null {
  const cb = (body as { Body?: { stkCallback?: { CheckoutRequestID?: string; ResultCode?: number | string; ResultDesc?: string; CallbackMetadata?: { Item?: { Name: string; Value?: string | number }[] } } } })?.Body?.stkCallback;
  if (!cb?.CheckoutRequestID || cb.ResultCode === undefined) return null;
  const item = (name: string) => cb.CallbackMetadata?.Item?.find((i) => i.Name === name)?.Value;
  const base = outcome(Number(cb.ResultCode), cb.ResultDesc ?? "");
  const receipt = item("MpesaReceiptNumber");
  return {
    checkoutRequestId: cb.CheckoutRequestID,
    amount: item("Amount") == null ? undefined : Number(item("Amount")),
    phone: item("PhoneNumber") == null ? undefined : String(item("PhoneNumber")),
    ...(base.status === "succeeded" ? { ...base, receipt: receipt == null ? undefined : String(receipt) } : base),
  };
}
