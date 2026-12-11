import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { branches, integrations, paymentRequests, schema, sql, withTenant } from "@tecler/db";
import { saveIntegration } from "@tecler/module-settings/integrations";
import { applyMpesaCallback, applyPesapalIpn, callbackToken, cancelPayment, checkPayment, checkToken, paymentOptions, startPayment } from "../src/payments";
import { recordSale } from "../src/server";

process.env.BETTER_AUTH_SECRET ??= "test-secret-test-secret-test-secret";
const migrationsFolder = fileURLToPath(new URL("../../../packages/db/migrations", import.meta.url));
let db: ReturnType<typeof drizzle<typeof schema>>;
let branchA = "";
const BASE = "https://shop.example";

function fakeFetch(routes: Record<string, unknown>, calls: string[] = []) {
  return (async (url: string, init?: RequestInit) => {
    calls.push(`${url} ${init?.body ?? ""}`);
    const key = Object.keys(routes).find((k) => url.includes(k));
    return new Response(JSON.stringify(key ? routes[key] : {}), { status: key ? 200 : 404 });
  }) as unknown as typeof fetch;
}
const age = (id: string) => withTenant(db, "org_a", (tx) => tx.update(paymentRequests).set({ updatedAt: new Date(Date.now() - 60_000) }).where(sql`id = ${id}`));

beforeAll(async () => {
  const client = new PGlite();
  db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder });
  await db.execute(sql`insert into "organization"(id, name, slug) values ('org_a','Mama Njeri','a'), ('org_b','Other','b')`);
  await client.exec(`
    create role tecler_app;
    grant usage on schema core, inventory, pos to tecler_app;
    grant select, insert, update, delete on all tables in schema core, inventory, pos to tecler_app;
    grant usage on all sequences in schema core, inventory, pos to tecler_app;
    set role tecler_app;`);
  await withTenant(db, "org_a", async (tx) => {
    const [b] = await tx.insert(branches).values({ orgId: "org_a", name: "Main" }).returning();
    branchA = b!.id;
    await saveIntegration(tx, "org_a", "u1", "mpesa_daraja", { environment: "sandbox", shortcodeType: "paybill", shortcode: "174379", consumerKey: "k", consumerSecret: "s", passkey: "pk" }, true);
    await saveIntegration(tx, "org_a", "u1", "pesapal", { environment: "sandbox", consumerKey: "k", consumerSecret: "s" }, true);
  });
});

describe("till payment requests", () => {
  it("lists the prompt payments a shop has switched on", async () => {
    expect(await withTenant(db, "org_a", (tx) => paymentOptions(tx))).toEqual({ mpesaPrompt: true, pesapal: true, cardTerminal: false });
    expect(await withTenant(db, "org_b", (tx) => paymentOptions(tx))).toEqual({ mpesaPrompt: false, pesapal: false, cardTerminal: false });
  });

  it("sends an M-Pesa prompt with a signed callback and accepts only the matching callback", async () => {
    const calls: string[] = [];
    const f = fakeFetch({ "/oauth/": { access_token: "t" }, "/stkpush/": { ResponseCode: "0", CheckoutRequestID: "ws_CO_9" } }, calls);
    const id = crypto.randomUUID();
    const v = await withTenant(db, "org_a", (tx) => startPayment(tx, "org_a", "u1", { requestId: id, branchId: branchA, provider: "mpesa_daraja", amount: 300, phone: "0712345678", reference: "Mama Njeri" }, BASE, f));
    expect(v).toMatchObject({ status: "pending", method: "mpesa", amount: 300 });
    const push = calls.find((c) => c.includes("/stkpush/"))!;
    expect(push).toContain(`${BASE}/api/payments/mpesa/callback/org_a/${id}?t=${callbackToken("org_a", id)}`);
    expect(checkToken(callbackToken("org_a", id), "org_a", id)).toBe(true);
    expect(checkToken("forged", "org_a", id)).toBe(false);

    // Starting again with the same id doesn't send a second prompt.
    await withTenant(db, "org_a", (tx) => startPayment(tx, "org_a", "u1", { requestId: id, branchId: branchA, provider: "mpesa_daraja", amount: 300, phone: "0712345678", reference: "x" }, BASE, f));
    expect(calls.filter((c) => c.includes("/stkpush/"))).toHaveLength(1);

    const cb = (ref: string, amount: number) => ({ Body: { stkCallback: { CheckoutRequestID: ref, ResultCode: 0, ResultDesc: "ok", CallbackMetadata: { Item: [{ Name: "Amount", Value: amount }, { Name: "MpesaReceiptNumber", Value: "TLK9" }] } } } });
    expect(await withTenant(db, "org_a", (tx) => applyMpesaCallback(tx, id, cb("ws_CO_other", 300)))).toBe(false);
    expect(await withTenant(db, "org_a", (tx) => applyMpesaCallback(tx, id, cb("ws_CO_9", 300)))).toBe(true);
    expect(await withTenant(db, "org_a", (tx) => checkPayment(tx, id))).toMatchObject({ status: "succeeded", receipt: "TLK9" });
    // Other shops can't see it.
    expect(await withTenant(db, "org_b", (tx) => checkPayment(tx, id))).toBeNull();
  });

  it("asks Safaricom when no callback arrives", async () => {
    const f = fakeFetch({ "/oauth/": { access_token: "t" }, "/stkpush/": { ResponseCode: "0", CheckoutRequestID: "ws_CO_10" }, "/stkpushquery/": { ResultCode: "1032", ResultDesc: "cancelled" } });
    const id = crypto.randomUUID();
    await withTenant(db, "org_a", (tx) => startPayment(tx, "org_a", "u1", { requestId: id, branchId: branchA, provider: "mpesa_daraja", amount: 50, phone: "0712345678", reference: "x" }, BASE, f));
    await age(id);
    expect(await withTenant(db, "org_a", (tx) => checkPayment(tx, id, f))).toMatchObject({ status: "cancelled", message: "The customer cancelled the prompt." });
  });

  it("records a refused prompt as failed with the reason", async () => {
    const f = fakeFetch({ "/oauth/": { access_token: "t" }, "/stkpush/": { errorMessage: "Bad Request - Invalid PhoneNumber" } });
    const v = await withTenant(db, "org_a", (tx) => startPayment(tx, "org_a", "u1", { requestId: crypto.randomUUID(), branchId: branchA, provider: "mpesa_daraja", amount: 50, phone: "0712345678", reference: "x" }, BASE, f));
    expect(v).toMatchObject({ status: "failed", message: "Bad Request - Invalid PhoneNumber" });
  });

  it("registers Pesapal notifications once, opens the payment page and confirms through the IPN", async () => {
    const calls: string[] = [];
    let paid = false;
    const routes: Record<string, unknown> = {
      "/RequestToken": { token: "jwt" }, "/RegisterIPN": { ipn_id: "ipn-1" },
      "/SubmitOrderRequest": { order_tracking_id: "otid-1", redirect_url: "https://cybqa.pesapal.com/pay/1" },
    };
    const f = (async (url: string, init?: RequestInit) => {
      if (url.includes("GetTransactionStatus")) return new Response(JSON.stringify(paid ? { status_code: 1, confirmation_code: "PP1", payment_method: "Visa", amount: 500 } : { status_code: 0 }));
      return fakeFetch(routes, calls)(url, init);
    }) as unknown as typeof fetch;
    const id = crypto.randomUUID();
    const v = await withTenant(db, "org_a", (tx) => startPayment(tx, "org_a", "u1", { requestId: id, branchId: branchA, provider: "pesapal", amount: 500, phone: "0712345678", reference: "Mama Njeri" }, BASE, f));
    expect(v).toMatchObject({ status: "pending", redirectUrl: "https://cybqa.pesapal.com/pay/1" });
    const [cfg] = await withTenant(db, "org_a", (tx) => tx.select().from(integrations).where(sql`provider = 'pesapal'`));
    expect(cfg!.config.ipnId).toBe("ipn-1");
    expect(calls.find((c) => c.includes("RegisterIPN"))).toContain(`/api/payments/pesapal/ipn/org_a?t=${callbackToken("org_a", "pesapal-ipn")}`);

    expect(await withTenant(db, "org_a", (tx) => applyPesapalIpn(tx, "otid-1", f))).toMatchObject({ status: "pending" });
    paid = true;
    expect(await withTenant(db, "org_a", (tx) => applyPesapalIpn(tx, "otid-1", f))).toMatchObject({ status: "succeeded", receipt: "PP1", method: "card" });

    // A second Pesapal payment reuses the stored IPN.
    await withTenant(db, "org_a", (tx) => startPayment(tx, "org_a", "u1", { requestId: crypto.randomUUID(), branchId: branchA, provider: "pesapal", amount: 20, email: "a@b.ke", reference: "x" }, BASE, f));
    expect(calls.filter((c) => c.includes("RegisterIPN"))).toHaveLength(1);
  });

  it("links split payments to the sale and warns about unconfirmed ones", async () => {
    const f = fakeFetch({ "/oauth/": { access_token: "t" }, "/stkpush/": { ResponseCode: "0", CheckoutRequestID: "ws_CO_11" } });
    const mpesa = crypto.randomUUID();
    await withTenant(db, "org_a", (tx) => startPayment(tx, "org_a", "u1", { requestId: mpesa, branchId: branchA, provider: "mpesa_daraja", amount: 100, phone: "0712345678", reference: "x" }, BASE, f));
    await withTenant(db, "org_a", (tx) => cancelPayment(tx, mpesa));
    const saleId = crypto.randomUUID();
    const r = await withTenant(db, "org_a", (tx) => recordSale(tx, "org_a", "till-1", {
      id: saleId, branchId: branchA, soldAt: new Date().toISOString(),
      lines: [{ itemCode: "", classCode: "", name: "Bread", unitPrice: 160, quantity: 1, taxType: "B" }],
      payments: [{ method: "cash", amount: 60, change: 40 }, { method: "mpesa", amount: 100, requestId: mpesa }],
    }, "u1"));
    expect(r.status).toBe("created");
    expect(r.warnings.join(" ")).toContain("cancelled");
    const [row] = await withTenant(db, "org_a", (tx) => tx.select().from(paymentRequests).where(sql`id = ${mpesa}`));
    expect(row!.saleId).toBe(saleId);
  });
});
