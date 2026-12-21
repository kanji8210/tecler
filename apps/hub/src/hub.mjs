// TECLER Hub, first test build.
//
// The hub runs on the shop's PC. Tills run in the browser from the TECLER website
// (an https:// page), so the question this build answers is: can such a page reach
// a program on the shop's own Wi-Fi? Browsers only allow it when:
//   1. the hub speaks HTTPS with a certificate the browser trusts (an https page
//      may not call plain http://, "mixed content"), and
//   2. the hub answers the Private / Local Network Access check that Chrome and
//      Edge send before a public website talks to a device on the local network.
//
// The hub serves HTTPS (with its own certificate, or one you give it) and plain
// HTTP side by side, so the till's test page can show which one gets through.

import http from "node:http";
import https from "node:https";
import os from "node:os";
import { randomUUID } from "node:crypto";

export const HUB_VERSION = "0.1.0";

/** IPv4 addresses of this PC on the local network (Wi-Fi, Ethernet). */
export function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family === "IPv4" && !a.internal) out.push(a.address);
    }
  }
  return out;
}

/** Self-signed certificate for this PC's addresses. Browsers warn until it's trusted. */
export async function selfSignedCertificate(addresses = lanAddresses()) {
  const { generate } = await import("selfsigned");
  const now = new Date();
  const pems = await generate([{ name: "commonName", value: "TECLER Hub" }], {
    keyType: "ec",
    curve: "P-256",
    algorithm: "sha256",
    notBeforeDate: now,
    notAfterDate: new Date(now.getTime() + 365 * 24 * 3600 * 1000),
    extensions: [
      { name: "basicConstraints", cA: false },
      { name: "keyUsage", digitalSignature: true, keyEncipherment: true },
      { name: "extKeyUsage", serverAuth: true },
      {
        name: "subjectAltName",
        altNames: [
          { type: 2, value: "localhost" },
          { type: 7, ip: "127.0.0.1" },
          ...addresses.map((ip) => ({ type: 7, ip })),
        ],
      },
    ],
  });
  return { cert: pems.cert, key: pems.private };
}

function cors(req, res) {
  const origin = req.headers.origin;
  // Test build: any site may call it, so a preview deploy can run the test too.
  // The real hub will only answer the shop's TECLER address and registered tills.
  res.setHeader("Access-Control-Allow-Origin", origin ?? "*");
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "content-type");
  res.setHeader("Access-Control-Max-Age", "600");
  // Chrome's Private Network Access preflight. Without this the request is refused.
  if (req.headers["access-control-request-private-network"]) {
    res.setHeader("Access-Control-Allow-Private-Network", "true");
  }
}

function sendJson(res, status, body) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

function readBody(req, limit = 256 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error("too large"));
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

const page = (name) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>TECLER Hub</title>
<body style="font-family:system-ui;max-width:32rem;margin:3rem auto;padding:0 1rem;color:#13262b">
<h1>TECLER Hub is running</h1>
<p><b>${name.replace(/[<>&"]/g, "")}</b> can be reached from this device.</p>
<p>You can close this tab and go back to the till's hub test.</p></body>`;

/**
 * Handles hub requests. `state` keeps what tills sent during the test, in memory.
 * Routes: GET / (a page to open once, to accept the certificate), GET /health,
 * POST /sales (a till sends a test sale), GET /sales (what the hub holds).
 */
export function createHandler({ name, scheme, state }) {
  return async (req, res) => {
    cors(req, res);
    const url = new URL(req.url ?? "/", "http://hub");
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      return res.end();
    }
    try {
      if (req.method === "GET" && url.pathname === "/") {
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        return res.end(page(name));
      }
      if (req.method === "GET" && url.pathname === "/health") {
        return sendJson(res, 200, {
          ok: true,
          hub: name,
          version: HUB_VERSION,
          scheme,
          time: new Date().toISOString(),
          addresses: lanAddresses(),
          sales: state.sales.size,
        });
      }
      if (req.method === "POST" && url.pathname === "/sales") {
        const sale = JSON.parse(await readBody(req));
        if (!sale || typeof sale.id !== "string" || sale.id.length > 64) {
          return sendJson(res, 400, { ok: false, error: "A sale needs an id" });
        }
        // Same id twice is the same sale, as on the cloud: retries never duplicate.
        const duplicate = state.sales.has(sale.id);
        if (!duplicate) state.sales.set(sale.id, { ...sale, receivedAt: new Date().toISOString(), via: scheme });
        return sendJson(res, 200, { ok: true, id: sale.id, duplicate, sales: state.sales.size });
      }
      if (req.method === "GET" && url.pathname === "/sales") {
        return sendJson(res, 200, { ok: true, sales: [...state.sales.values()].slice(-50) });
      }
      return sendJson(res, 404, { ok: false, error: "Not found" });
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e instanceof Error ? e.message : "Bad request" });
    }
  };
}

/**
 * Starts the hub. Pass `cert` and `key` (PEM) to use a real certificate;
 * otherwise it makes a self-signed one. Port 0 picks a free port (tests).
 */
export async function startHub({ name = os.hostname(), httpPort = 8780, httpsPort = 8743, host = "0.0.0.0", cert, key } = {}) {
  const state = { sales: new Map() };
  const tls = cert && key ? { cert, key, selfSigned: false } : { ...(await selfSignedCertificate()), selfSigned: true };
  const httpServer = http.createServer(createHandler({ name, scheme: "http", state }));
  const httpsServer = https.createServer({ cert: tls.cert, key: tls.key }, createHandler({ name, scheme: "https", state }));
  const listen = (server, port) =>
    new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, host, () => resolve(server.address().port));
    });
  const ports = { http: await listen(httpServer, httpPort), https: await listen(httpsServer, httpsPort) };
  return {
    name,
    ports,
    state,
    selfSigned: tls.selfSigned,
    cert: tls.cert,
    close: () => Promise.all([httpServer, httpsServer].map((s) => new Promise((r) => s.close(() => r())))),
  };
}
