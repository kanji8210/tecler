"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, CircleDashed, ClipboardCopy, Loader2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { Wordmark } from "@/components/wordmark";

const HTTP_PORT = 8780;
const HTTPS_PORT = 8743;
const STORE_KEY = "tecler-hub-test-address";

type Status = "idle" | "running" | "ok" | "failed";
type Result = { status: Status; detail?: string; ms?: number };
type Way = "local" | "https" | "plain";

/**
 * Three ways a browser till can reach the hub on the shop's Wi-Fi:
 * - local: plain http with `targetAddressSpace: "local"`. Chrome and Edge ask
 *   once to "access devices on your local network", then allow it. No certificate.
 * - https: the hub's own certificate. Works in any browser once the certificate
 *   is trusted (opening the hub page and accepting the warning, for this test).
 * - plain: ordinary http. Expected to be blocked as mixed content; shown as a baseline.
 */
const WAYS: Array<{ id: Way; title: string; help: string }> = [
  {
    id: "local",
    title: "Local network permission (Chrome, Edge)",
    help: "Plain HTTP, declared as a local network call. The browser should ask to let TECLER reach devices on your network: choose Allow.",
  },
  {
    id: "https",
    title: "HTTPS with the hub's certificate",
    help: "Works in every browser once the certificate is trusted. If it fails, open the hub page below, accept the warning (Advanced, then Proceed), come back and run again.",
  },
  {
    id: "plain",
    title: "Plain HTTP (expected to be blocked)",
    help: "An https:// page may not call http:// without the local network permission. Blocked here is the expected result.",
  },
];

function urlFor(way: Way, host: string, path: string) {
  return way === "https" ? `https://${host}:${HTTPS_PORT}${path}` : `http://${host}:${HTTP_PORT}${path}`;
}

async function call(way: Way, host: string, path: string, init: RequestInit = {}) {
  const options: RequestInit & { targetAddressSpace?: string } = {
    ...init,
    mode: "cors",
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  };
  // 127.0.0.1 and localhost are "loopback" (a hub on this same device); the rest is "local".
  if (way === "local") options.targetAddressSpace = /^(127\.|localhost$|\[?::1\]?$)/.test(host) ? "loopback" : "local";
  const res = await fetch(urlFor(way, host, path), options);
  if (!res.ok) throw new Error(`The hub answered ${res.status}`);
  return res.json();
}

function explain(e: unknown) {
  if (e instanceof DOMException && e.name === "TimeoutError") return "No answer in 8 seconds. Is the hub running, and is this device on the same Wi-Fi?";
  if (e instanceof Error) return `${e.name}: ${e.message}`;
  return String(e);
}

/** Health check, two test sales (the second a retry of the first) and ten round trips. */
async function runWay(way: Way, host: string): Promise<Result> {
  const started = performance.now();
  try {
    const health = await call(way, host, "/health");
    const id = crypto.randomUUID();
    const sale = JSON.stringify({ id, total: 100, test: true, from: navigator.userAgent.slice(0, 120) });
    const headers = { "content-type": "application/json" };
    const first = await call(way, host, "/sales", { method: "POST", headers, body: sale });
    const retry = await call(way, host, "/sales", { method: "POST", headers, body: sale });
    if (first.duplicate || !retry.duplicate) throw new Error("The hub did not recognise a retried sale");
    const t0 = performance.now();
    for (let i = 0; i < 10; i++) await call(way, host, "/health");
    const avg = Math.round((performance.now() - t0) / 10);
    return {
      status: "ok",
      ms: Math.round(performance.now() - started),
      detail: `Reached "${health.hub}" (hub ${health.version}). Test sale sent and its retry recognised. Average round trip ${avg} ms.`,
    };
  } catch (e) {
    return { status: "failed", ms: Math.round(performance.now() - started), detail: explain(e) };
  }
}

async function permissionState() {
  try {
    const p = await navigator.permissions.query({ name: "local-network" as PermissionName });
    return p.state;
  } catch {
    return "not supported by this browser";
  }
}

function Icon({ status }: { status: Status }) {
  if (status === "ok") return <CheckCircle2 className="text-teal" size={22} aria-label="Worked" />;
  if (status === "failed") return <XCircle className="text-red-700" size={22} aria-label="Failed" />;
  if (status === "running") return <Loader2 className="animate-spin text-muted" size={22} aria-label="Running" />;
  return <CircleDashed className="text-muted" size={22} aria-label="Not run" />;
}

export function HubTest() {
  const [host, setHost] = useState("");
  const [results, setResults] = useState<Record<Way, Result>>({ local: { status: "idle" }, https: { status: "idle" }, plain: { status: "idle" } });
  const [env, setEnv] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState(false);
  const busy = Object.values(results).some((r) => r.status === "running");

  useEffect(() => {
    setHost(localStorage.getItem(STORE_KEY) ?? "");
    permissionState().then((perm) =>
      setEnv({
        Page: location.origin,
        "Secure page": String(window.isSecureContext),
        "Local network permission": perm,
        Browser: navigator.userAgent,
      }),
    );
  }, []);

  async function run(e: React.FormEvent) {
    e.preventDefault();
    const h = host.trim().replace(/^https?:\/\//, "").replace(/[:/].*$/, "");
    if (!h) return;
    setHost(h);
    localStorage.setItem(STORE_KEY, h);
    // One at a time, so a permission prompt from the first isn't confused with the others.
    for (const { id } of WAYS) {
      setResults((r) => ({ ...r, [id]: { status: "running" } }));
      const result = await runWay(id, h);
      setResults((r) => ({ ...r, [id]: result }));
    }
    const perm = await permissionState();
    setEnv((v) => ({ ...v, "Local network permission": perm }));
  }

  async function copy() {
    const lines = [
      `TECLER hub test, ${new Date().toISOString()}`,
      `Hub address: ${host}`,
      ...Object.entries(env).map(([k, v]) => `${k}: ${v}`),
      ...WAYS.map(({ id, title }) => `${title}: ${results[id].status}${results[id].detail ? ` (${results[id].detail})` : ""}`),
    ];
    await navigator.clipboard.writeText(lines.join("\n"));
    setCopied(true);
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col gap-6 p-6">
      <header className="flex items-center justify-between">
        <Wordmark size={24} />
        <Link href="/till" className="text-sm font-semibold text-teal underline">Back to the till</Link>
      </header>
      <div>
        <h1 className="font-display text-2xl font-bold">Hub test</h1>
        <p className="mt-1 text-muted">
          Checks whether this till can reach the TECLER Hub on the shop&apos;s PC over Wi-Fi, without the internet. Start the hub on the PC first; it prints its address.
        </p>
      </div>

      <Card>
        <form onSubmit={run} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex flex-1 flex-col gap-1.5">
            <Label htmlFor="host">Hub address</Label>
            <Input id="host" value={host} onChange={(e) => setHost(e.target.value)} placeholder="e.g. 192.168.1.20" inputMode="decimal" autoComplete="off" required />
          </div>
          <Button type="submit" disabled={busy}>{busy ? "Testing…" : "Run the test"}</Button>
        </form>
        {host && (
          <p className="mt-3 text-sm text-muted">
            Hub page, to trust its certificate:{" "}
            <a className="font-semibold text-teal underline" href={`https://${host}:${HTTPS_PORT}/`} target="_blank" rel="noreferrer">
              https://{host}:{HTTPS_PORT}
            </a>
          </p>
        )}
      </Card>

      <ol className="flex flex-col gap-3">
        {WAYS.map(({ id, title, help }) => (
          <li key={id}>
            <Card className="flex gap-3">
              <Icon status={results[id].status} />
              <div className="min-w-0 flex-1">
                <h2 className="font-semibold">{title}</h2>
                <p className="mt-1 text-sm text-muted">{help}</p>
                {results[id].detail && <p className="mt-2 break-words text-sm">{results[id].detail}</p>}
              </div>
            </Card>
          </li>
        ))}
      </ol>

      <Card>
        <h2 className="font-semibold">This device</h2>
        <dl className="mt-2 grid gap-1 text-sm">
          {Object.entries(env).map(([k, v]) => (
            <div key={k} className="grid grid-cols-[10rem_1fr] gap-2">
              <dt className="text-muted">{k}</dt>
              <dd className="break-words">{v}</dd>
            </div>
          ))}
        </dl>
        <Button variant="outline" className="mt-4" onClick={copy} disabled={busy}>
          <ClipboardCopy size={16} /> {copied ? "Copied" : "Copy results"}
        </Button>
      </Card>
    </main>
  );
}
