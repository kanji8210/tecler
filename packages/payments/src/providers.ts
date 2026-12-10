/**
 * Catalogue of integrations a shop can connect from Settings > Integrations.
 * Each shop brings its own accounts and keys; TECLER never holds merchant money.
 * Secret fields are encrypted before they reach the database.
 */

export type IntegrationCategory = "payments" | "tax" | "messaging";

export interface IntegrationField {
  key: string;
  label: string;
  type: "text" | "secret" | "select";
  options?: { value: string; label: string }[];
  placeholder?: string;
  help?: string;
  required?: boolean;
}

export interface IntegrationProvider {
  id: string;
  name: string;
  category: IntegrationCategory;
  summary: string;
  /** Where the merchant gets their keys. */
  signupUrl: string;
  fields: IntegrationField[];
  /** Has a live "Test connection" check. */
  testable: boolean;
  status?: "available" | "coming_soon";
}

const env = (help?: string): IntegrationField => ({
  key: "environment",
  label: "Environment",
  type: "select",
  options: [
    { value: "sandbox", label: "Sandbox (testing)" },
    { value: "production", label: "Live" },
  ],
  required: true,
  help,
});

export const INTEGRATIONS: IntegrationProvider[] = [
  {
    id: "mpesa_daraja",
    name: "M-Pesa (Daraja)",
    category: "payments",
    summary: "STK push from the till and automatic matching of Buy Goods and Paybill payments, straight from Safaricom.",
    signupUrl: "https://developer.safaricom.co.ke/",
    testable: true,
    fields: [
      env("Use sandbox until Safaricom approves your app for go-live."),
      {
        key: "shortcodeType",
        label: "Account type",
        type: "select",
        options: [
          { value: "till", label: "Buy Goods (till number)" },
          { value: "paybill", label: "Paybill" },
        ],
        required: true,
      },
      { key: "shortcode", label: "Till or Paybill number", type: "text", placeholder: "174379", required: true },
      { key: "storeNumber", label: "Store number (Buy Goods only)", type: "text", help: "The head office number Safaricom gave with your till." },
      { key: "consumerKey", label: "Consumer key", type: "secret", required: true },
      { key: "consumerSecret", label: "Consumer secret", type: "secret", required: true },
      { key: "passkey", label: "Lipa na M-Pesa passkey", type: "secret", required: true },
    ],
  },
  {
    id: "pesapal",
    name: "Pesapal",
    category: "payments",
    summary: "Visa and Mastercard, Airtel Money and M-Pesa through one Pesapal merchant account.",
    signupUrl: "https://www.pesapal.com/",
    testable: true,
    fields: [
      env(),
      { key: "consumerKey", label: "Consumer key", type: "secret", required: true },
      { key: "consumerSecret", label: "Consumer secret", type: "secret", required: true },
      { key: "ipnId", label: "IPN ID", type: "text", help: "Filled in automatically once payment notifications are registered." },
    ],
  },
  {
    id: "card_terminal",
    name: "Card terminal (PDQ)",
    category: "payments",
    summary: "Use your bank's card machine. The cashier types the approval code into the till so the sale reconciles.",
    signupUrl: "https://www.centralbank.go.ke/",
    testable: false,
    fields: [
      { key: "bank", label: "Bank or acquirer", type: "text", placeholder: "Equity, KCB, I&M...", required: true },
      { key: "terminalId", label: "Terminal ID", type: "text" },
      { key: "merchantId", label: "Merchant ID", type: "text" },
    ],
  },
  {
    id: "airtel_money",
    name: "Airtel Money",
    category: "payments",
    summary: "Direct Airtel Money collections.",
    signupUrl: "https://developers.airtel.africa/",
    testable: false,
    status: "coming_soon",
    fields: [],
  },
  {
    id: "kra_etims",
    name: "KRA eTIMS (OSCU)",
    category: "tax",
    summary: "Sign every sale with KRA and print the QR code on receipts. Register for eTIMS under your PIN and choose TECLER as your integrator first.",
    signupUrl: "https://etims.kra.go.ke/",
    testable: false,
    fields: [
      env("Sandbox until TECLER's integrator certification is complete."),
      { key: "kraPin", label: "Business KRA PIN", type: "text", placeholder: "P051234567X", required: true },
      { key: "branchId", label: "eTIMS branch ID", type: "text", placeholder: "00", required: true },
      { key: "deviceSerial", label: "Device serial number", type: "text", help: "From your eTIMS OSCU approval." },
      { key: "cmcKey", label: "Communication key (cmcKey)", type: "secret", help: "Set automatically when the device is initialised." },
    ],
  },
  {
    id: "africastalking",
    name: "SMS (Africa's Talking)",
    category: "messaging",
    summary: "Send receipts, credit reminders and daily summaries by SMS.",
    signupUrl: "https://africastalking.com/",
    testable: true,
    fields: [
      env(),
      { key: "username", label: "Username", type: "text", placeholder: "sandbox", required: true },
      { key: "apiKey", label: "API key", type: "secret", required: true },
      { key: "senderId", label: "Sender ID", type: "text", placeholder: "TECLER" },
    ],
  },
  {
    id: "whatsapp",
    name: "WhatsApp Business",
    category: "messaging",
    summary: "Send receipts and the owner's daily summary on WhatsApp.",
    signupUrl: "https://business.whatsapp.com/",
    testable: false,
    status: "coming_soon",
    fields: [],
  },
];

export function getProvider(id: string) {
  return INTEGRATIONS.find((p) => p.id === id);
}

export interface TestResult {
  ok: boolean;
  message: string;
}

const DARAJA = { sandbox: "https://sandbox.safaricom.co.ke", production: "https://api.safaricom.co.ke" };
const PESAPAL = { sandbox: "https://cybqa.pesapal.com/pesapalv3", production: "https://pay.pesapal.com/v3" };
const AT = { sandbox: "https://api.sandbox.africastalking.com", production: "https://api.africastalking.com" };

type Env = keyof typeof DARAJA;
const pickEnv = (v: string | undefined): Env => (v === "production" ? "production" : "sandbox");

/** Check the keys by asking the provider for an access token. Nothing is charged. */
export async function testConnection(providerId: string, values: Record<string, string>, fetchImpl: typeof fetch = fetch): Promise<TestResult> {
  const e = pickEnv(values.environment);
  try {
    if (providerId === "mpesa_daraja") {
      const basic = Buffer.from(`${values.consumerKey}:${values.consumerSecret}`).toString("base64");
      const res = await fetchImpl(`${DARAJA[e]}/oauth/v1/generate?grant_type=client_credentials`, { headers: { Authorization: `Basic ${basic}` } });
      if (!res.ok) return { ok: false, message: `Safaricom refused the keys (HTTP ${res.status}). Check the consumer key and secret.` };
      const body = (await res.json()) as { access_token?: string };
      return body.access_token ? { ok: true, message: "Connected to Safaricom Daraja." } : { ok: false, message: "Safaricom did not return a token." };
    }
    if (providerId === "pesapal") {
      const res = await fetchImpl(`${PESAPAL[e]}/api/Auth/RequestToken`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ consumer_key: values.consumerKey, consumer_secret: values.consumerSecret }),
      });
      const body = (await res.json().catch(() => ({}))) as { token?: string; error?: { message?: string } };
      return body.token ? { ok: true, message: "Connected to Pesapal." } : { ok: false, message: body.error?.message ?? `Pesapal refused the keys (HTTP ${res.status}).` };
    }
    if (providerId === "africastalking") {
      const res = await fetchImpl(`${AT[e]}/version1/user?username=${encodeURIComponent(values.username ?? "")}`, {
        headers: { apiKey: values.apiKey ?? "", Accept: "application/json" },
      });
      if (!res.ok) return { ok: false, message: `Africa's Talking refused the keys (HTTP ${res.status}).` };
      const body = (await res.json()) as { UserData?: { balance?: string } };
      return { ok: true, message: `Connected. SMS balance: ${body.UserData?.balance ?? "unknown"}.` };
    }
    return { ok: false, message: "This integration has no live test yet." };
  } catch {
    return { ok: false, message: "Could not reach the provider. Check the internet connection and try again." };
  }
}
