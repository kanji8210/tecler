import { describe, expect, it } from "vitest";
import { darajaConfig, darajaTimestamp, normaliseKenyanPhone, parseStkCallback, PaymentError, stkPush, stkQuery } from "./daraja";
import { pesapalConfig, registerIpn, submitOrder, transactionStatus } from "./pesapal";

type Call = { url: string; init?: RequestInit };
function fakeFetch(routes: Record<string, unknown>, calls: Call[] = []) {
  return (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const key = Object.keys(routes).find((k) => url.includes(k));
    const body = key ? routes[key] : { error: "no route" };
    return new Response(JSON.stringify(body), { status: key ? 200 : 404 });
  }) as unknown as typeof fetch;
}

const till = darajaConfig({ environment: "sandbox", shortcodeType: "till", shortcode: "5123456", storeNumber: "7654321", consumerKey: "k", consumerSecret: "s", passkey: "pk" });

describe("M-Pesa STK push", () => {
  it("normalises Kenyan phone numbers", () => {
    expect(normaliseKenyanPhone("0712 345 678")).toBe("254712345678");
    expect(normaliseKenyanPhone("+254 110 123456")).toBe("254110123456");
    expect(normaliseKenyanPhone("712345678")).toBe("254712345678");
    expect(normaliseKenyanPhone("0612345678")).toBeNull();
  });

  it("uses Nairobi time for the timestamp", () => {
    expect(darajaTimestamp(new Date("2026-12-11T21:30:05Z"))).toBe("20261212003005");
  });

  it("sends a Buy Goods prompt signed by the store number and paid to the till", async () => {
    const calls: Call[] = [];
    const f = fakeFetch({ "/oauth/": { access_token: "tok" }, "/stkpush/": { ResponseCode: "0", CheckoutRequestID: "ws_CO_1" } }, calls);
    const r = await stkPush(till, { phone: "0712345678", amount: 249.5, reference: "Mama Njeri #1", description: "TECLER sale", callbackUrl: "https://x/cb" }, f, new Date("2026-12-11T09:00:00Z"));
    expect(r).toEqual({ checkoutRequestId: "ws_CO_1", phone: "254712345678", amount: 250 });
    const body = JSON.parse(String(calls[1]!.init!.body));
    expect(body).toMatchObject({ BusinessShortCode: "7654321", PartyB: "5123456", TransactionType: "CustomerBuyGoodsOnline", Amount: 250, PartyA: "254712345678", AccountReference: "MamaNjeri1", Timestamp: "20261211120000" });
    expect(Buffer.from(body.Password, "base64").toString()).toBe("7654321pk20261211120000");
    expect(calls[1]!.init!.headers).toMatchObject({ Authorization: "Bearer tok" });
  });

  it("explains refusals", async () => {
    const f = fakeFetch({ "/oauth/": { access_token: "tok" }, "/stkpush/": { errorMessage: "Invalid PhoneNumber" } });
    await expect(stkPush(till, { phone: "0712345678", amount: 10, reference: "x", description: "x", callbackUrl: "https://x" }, f)).rejects.toThrow("Invalid PhoneNumber");
    await expect(stkPush(till, { phone: "12", amount: 10, reference: "x", description: "x", callbackUrl: "https://x" }, f)).rejects.toBeInstanceOf(PaymentError);
  });

  it("reads query results and callbacks", async () => {
    const pending = fakeFetch({ "/oauth/": { access_token: "t" }, "/stkpushquery/": { errorCode: "500.001.1001", errorMessage: "The transaction is being processed" } });
    expect(await stkQuery(till, "ws_CO_1", pending)).toEqual({ status: "pending" });
    const cancelled = fakeFetch({ "/oauth/": { access_token: "t" }, "/stkpushquery/": { ResultCode: "1032", ResultDesc: "Request cancelled by user" } });
    expect((await stkQuery(till, "ws_CO_1", cancelled)).status).toBe("cancelled");
    const ok = parseStkCallback({ Body: { stkCallback: { CheckoutRequestID: "ws_CO_1", ResultCode: 0, ResultDesc: "ok", CallbackMetadata: { Item: [{ Name: "Amount", Value: 250 }, { Name: "MpesaReceiptNumber", Value: "TLK1AB2CD3" }, { Name: "PhoneNumber", Value: 254712345678 }] } } } });
    expect(ok).toMatchObject({ checkoutRequestId: "ws_CO_1", status: "succeeded", receipt: "TLK1AB2CD3", amount: 250 });
    expect(parseStkCallback({ hello: 1 })).toBeNull();
  });
});

describe("Pesapal", () => {
  const cfg = pesapalConfig({ environment: "sandbox", consumerKey: "k", consumerSecret: "s", ipnId: "ipn-1" });
  it("registers an IPN, submits an order and reads its status", async () => {
    const calls: Call[] = [];
    const f = fakeFetch({
      "/RequestToken": { token: "jwt" },
      "/RegisterIPN": { ipn_id: "ipn-9" },
      "/SubmitOrderRequest": { order_tracking_id: "otid-1", redirect_url: "https://cybqa.pesapal.com/pay/1" },
      "/GetTransactionStatus": { status_code: 1, confirmation_code: "C123", payment_method: "Visa", amount: 500 },
    }, calls);
    expect(await registerIpn(cfg, "https://x/ipn", f)).toBe("ipn-9");
    const o = await submitOrder(cfg, { id: "req-1", amount: 500, description: "Sale", callbackUrl: "https://x/done", phone: "0712345678" }, f);
    expect(o).toEqual({ orderTrackingId: "otid-1", redirectUrl: "https://cybqa.pesapal.com/pay/1" });
    expect(JSON.parse(String(calls.find((c) => c.url.includes("Submit"))!.init!.body))).toMatchObject({ id: "req-1", currency: "KES", notification_id: "ipn-1" });
    expect(await transactionStatus(cfg, "otid-1", f)).toMatchObject({ status: "succeeded", method: "card", receipt: "C123", amount: 500 });
  });
  it("treats unpaid orders as pending", async () => {
    const f = fakeFetch({ "/RequestToken": { token: "jwt" }, "/GetTransactionStatus": { status_code: 0 } });
    expect(await transactionStatus(cfg, "otid-1", f)).toEqual({ status: "pending" });
  });
});
