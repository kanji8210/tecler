import https from "node:https";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startHub } from "./hub.mjs";

let hub;
beforeAll(async () => {
  hub = await startHub({ name: "Test hub", httpPort: 0, httpsPort: 0, host: "127.0.0.1" });
});
afterAll(() => hub?.close());

const httpUrl = (p) => `http://127.0.0.1:${hub.ports.http}${p}`;

/** HTTPS request that trusts only the hub's own certificate. */
function httpsJson(path, { method = "GET", headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = https.request(
      { host: "127.0.0.1", port: hub.ports.https, path, method, headers, ca: hub.cert },
      (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: data ? JSON.parse(data) : null }));
      },
    );
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

describe("hub", () => {
  it("answers health over HTTPS with a certificate that covers its address", async () => {
    const r = await httpsJson("/health");
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, hub: "Test hub", scheme: "https" });
    expect(hub.selfSigned).toBe(true);
  });

  it("answers Chrome's private network preflight", async () => {
    const r = await fetch(httpUrl("/sales"), {
      method: "OPTIONS",
      headers: {
        origin: "https://tecler.example",
        "access-control-request-method": "POST",
        "access-control-request-private-network": "true",
      },
    });
    expect(r.status).toBe(204);
    expect(r.headers.get("access-control-allow-private-network")).toBe("true");
    expect(r.headers.get("access-control-allow-origin")).toBe("https://tecler.example");
  });

  it("keeps each sale once, however many times a till sends it", async () => {
    const sale = JSON.stringify({ id: "sale-1", total: 250 });
    const send = () => fetch(httpUrl("/sales"), { method: "POST", headers: { "content-type": "application/json" }, body: sale }).then((r) => r.json());
    expect(await send()).toMatchObject({ ok: true, duplicate: false, sales: 1 });
    expect(await send()).toMatchObject({ ok: true, duplicate: true, sales: 1 });
    const viaHttps = await httpsJson("/sales");
    expect(viaHttps.body.sales).toHaveLength(1);
  });

  it("turns down a sale without an id", async () => {
    const r = await fetch(httpUrl("/sales"), { method: "POST", body: "{}" });
    expect(r.status).toBe(400);
  });
});
