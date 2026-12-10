import { describe, expect, it } from "vitest";
import { INTEGRATIONS, testConnection } from "./providers";

const reply = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe("integrations", () => {
  it("lists M-Pesa, Pesapal, card and eTIMS", () => {
    expect(INTEGRATIONS.map((p) => p.id)).toEqual(expect.arrayContaining(["mpesa_daraja", "pesapal", "card_terminal", "kra_etims"]));
  });

  it("reports a working Daraja key", async () => {
    const r = await testConnection("mpesa_daraja", { environment: "sandbox", consumerKey: "k", consumerSecret: "s" }, reply(200, { access_token: "t" }));
    expect(r.ok).toBe(true);
  });

  it("explains a refused Pesapal key", async () => {
    const r = await testConnection("pesapal", { consumerKey: "k", consumerSecret: "bad" }, reply(200, { error: { message: "Invalid consumer key" } }));
    expect(r).toEqual({ ok: false, message: "Invalid consumer key" });
  });
});
