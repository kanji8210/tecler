/**
 * The till's sync engine: sends sales made offline to the server and brings the
 * shop's products, prices and stock down to the device.
 *
 * It runs in the page and in the service worker (Background Sync), so it uses no
 * window or React APIs. A Web Lock makes sure only one tab or the worker syncs at a
 * time, and every change of state is broadcast so every open tab shows the same
 * pending count.
 *
 * Nothing here ever deletes a sale. A sale leaves the queue only when the server
 * answers that it has it (created or duplicate). A sale the server turns down is
 * kept, marked failed with the reason, until someone retries it.
 */
import { deviceId, getMeta, setMeta, tillDb, type CachedProduct, type PaymentOptions, type QueuedSale, type ReceiptHead } from "./till-db";

/** Sales per request. The server takes up to 500; smaller batches survive weak connections. */
const BATCH = 100;
const CHANNEL = "tecler-sync";
const LOCK = "tecler-sync";

export type AuthState = "ok" | "expired" | "revoked" | "denied" | "suspended" | "none";

export interface SyncState {
  syncing: boolean;
  /** Sales waiting to be sent from this shop. */
  pending: number;
  /** Sales the server turned down. */
  failed: number;
  /** Sales waiting for a different shop than the one signed in (after a sign-in change). */
  otherShop: number;
  oldestPendingAt: string | null;
  lastSyncAt: string | null;
  lastAttemptAt: string | null;
  lastError: string | null;
  auth: AuthState;
  registered: boolean;
  deviceName: string | null;
}

export interface SyncResult {
  ok: boolean;
  pushed: number;
  rejected: number;
  pulled: boolean;
  /** Network or server trouble worth retrying later. */
  retry: boolean;
  busy?: boolean;
  auth: AuthState;
}

interface CatalogResponse {
  orgId: string;
  branchId: string;
  branches: { id: string; name: string }[];
  device: { registered: boolean; name?: string; branchId?: string };
  version: string;
  products?: Omit<CachedProduct, "onHand">[];
  stock: Record<string, number>;
  cashier: string;
  role?: string;
  /** Set while the signed-in person works as a lower role. */
  actingAs?: string | null;
  realRole?: string;
  shopName?: string;
  payments?: PaymentOptions;
  receipt?: ReceiptHead;
  canRefund?: boolean;
}

const online = () => typeof navigator === "undefined" || navigator.onLine !== false;

/** Sales this device can send for the signed-in shop: not demo, and not tied to another shop. */
async function sendable(orgId: string | undefined): Promise<QueuedSale[]> {
  const waiting = await tillDb.sales.where("synced").equals(0).sortBy("soldAt");
  return waiting.filter((s) => !s.demo && (!s.orgId || !orgId || s.orgId === orgId));
}

export async function readState(): Promise<SyncState> {
  const orgId = await getMeta("orgId");
  const waiting = (await tillDb.sales.where("synced").equals(0).sortBy("soldAt")).filter((s) => !s.demo);
  const mine = waiting.filter((s) => !s.orgId || !orgId || s.orgId === orgId);
  const failed = await tillDb.sales.where("synced").equals(2).filter((s) => !s.demo).count();
  const meta = async (k: string) => (await getMeta(k)) ?? null;
  return {
    syncing: false,
    pending: mine.length,
    failed,
    otherShop: waiting.length - mine.length,
    oldestPendingAt: mine[0]?.soldAt ?? null,
    lastSyncAt: await meta("lastSyncAt"),
    lastAttemptAt: await meta("lastAttemptAt"),
    lastError: await meta("lastError"),
    auth: ((await getMeta("auth")) as AuthState | undefined) ?? (orgId ? "ok" : "none"),
    registered: (await getMeta("registered")) === "1",
    deviceName: await meta("deviceName"),
  };
}

let channel: BroadcastChannel | null = null;
function bus(): BroadcastChannel | null {
  if (typeof BroadcastChannel === "undefined") return null;
  channel ??= new BroadcastChannel(CHANNEL);
  return channel;
}

type Listener = (s: SyncState) => void;
const listeners = new Set<Listener>();

/** Follow sync state in this tab, including syncs run by other tabs or the service worker. */
export function onSyncState(fn: Listener): () => void {
  listeners.add(fn);
  const b = bus();
  const handler = (e: MessageEvent) => {
    if (e.data?.type === "state") fn(e.data.state as SyncState);
  };
  b?.addEventListener("message", handler);
  return () => {
    listeners.delete(fn);
    b?.removeEventListener("message", handler);
  };
}

async function publish(syncing = false): Promise<SyncState> {
  const state = { ...(await readState()), syncing };
  for (const fn of listeners) fn(state);
  bus()?.postMessage({ type: "state", state });
  return state;
}

/** Send state to every tab without changing anything, e.g. after a sale is queued. */
export const announce = () => publish(false);

async function setAuth(auth: AuthState) {
  await setMeta("auth", auth);
}

function authFrom(status: number, body: { error?: string } | null): AuthState | null {
  if (status === 401) return "expired";
  if (status === 403 && body?.error === "revoked") return "revoked";
  if (status === 403 && body?.error === "suspended") return "suspended";
  if (status === 403) return "denied";
  return null;
}

async function readJson<T>(res: Response): Promise<T | null> {
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/** Send waiting sales in batches. Stops at the first batch that can't get through. */
async function push(result: SyncResult): Promise<void> {
  const orgId = await getMeta("orgId");
  const id = await deviceId();
  const installed = (await getMeta("installed")) === "1";
  for (;;) {
    const queue = await sendable(orgId);
    if (queue.length === 0) return;
    const batch = queue.slice(0, BATCH);
    const failed = await tillDb.sales.where("synced").equals(2).count();
    const now = new Date().toISOString();
    let res: Response;
    try {
      res = await fetch("/api/sync/push", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deviceId: id,
          sales: batch.map(({ synced: _s, total: _t, demo: _d, error: _e, cashier: _c, orgId: _o, attempts: _a, lastTriedAt: _l, ...sale }) => sale),
          status: { pending: queue.length, failed, oldestPendingAt: queue[0]?.soldAt ?? null, installed },
        }),
      });
    } catch {
      result.retry = true;
      throw new Error("No connection to the server");
    }
    const body = await readJson<{ results?: { id: string; status: string; error?: string }[]; error?: string }>(res);
    const auth = authFrom(res.status, body);
    if (auth) {
      result.auth = auth;
      await setAuth(auth);
      throw new Error(auth === "expired" ? "Sign in again to send sales" : auth === "revoked" ? "This device was removed from the shop" : "This account can't sell on the till");
    }
    if (!res.ok || !body?.results) {
      result.retry = true;
      throw new Error(`The server couldn't take the sales (${res.status})`);
    }
    const byId = new Map(batch.map((s) => [s.id, s]));
    await tillDb.transaction("rw", tillDb.sales, async () => {
      for (const r of body.results!) {
        const sale = byId.get(r.id);
        if (!sale) continue;
        const attempts = (sale.attempts ?? 0) + 1;
        if (r.status === "created" || r.status === "duplicate") {
          await tillDb.sales.update(r.id, { synced: 1, error: undefined, attempts, lastTriedAt: now });
          result.pushed++;
        } else {
          await tillDb.sales.update(r.id, { synced: 2, error: r.error ?? "Turned down by the server", attempts, lastTriedAt: now });
          result.rejected++;
        }
      }
    });
    await setAuth("ok");
    await setMeta("lastSyncAt", now);
    // A batch the server answered only in part would loop forever; stop and try later.
    if (body.results.length < batch.length) return;
    await publish(true);
  }
}

/** Bring products, prices, stock and settings down. Products are only sent when they changed. */
async function pull(result: SyncResult): Promise<void> {
  const id = await deviceId();
  const have = (await getMeta("catalogVersion")) ?? "";
  const hasProducts = (await tillDb.products.count()) > 0;
  let res: Response;
  try {
    res = await fetch(`/api/sync/catalog?device=${encodeURIComponent(id)}&version=${hasProducts ? encodeURIComponent(have) : ""}`, { cache: "no-store", credentials: "same-origin" });
  } catch {
    result.retry = true;
    throw new Error("No connection to the server");
  }
  const body = await readJson<CatalogResponse & { error?: string }>(res);
  const auth = authFrom(res.status, body);
  if (auth) {
    result.auth = auth;
    // Never been signed in on this device: stay in demo mode quietly.
    if ((await getMeta("orgId")) || auth === "revoked") await setAuth(auth);
    throw new Error(auth === "expired" ? "Sign in again to update prices and stock" : auth === "revoked" ? "This device was removed from the shop" : "This account can't sell on the till");
  }
  if (res.status === 503) {
    // No database: the server is in demo mode, so the till is too.
    result.auth = "none";
    throw new Error("The server isn't set up yet");
  }
  if (!res.ok || !body) {
    result.retry = true;
    throw new Error(`Couldn't download products (${res.status})`);
  }

  const previousOrg = await getMeta("orgId");
  const shopChanged = !!previousOrg && previousOrg !== body.orgId;
  await tillDb.transaction("rw", tillDb.products, tillDb.meta, async () => {
    if (body.products) {
      await tillDb.products.clear();
      await tillDb.products.bulkPut(body.products.map((p) => ({ ...p, onHand: body.stock[p.id] ?? 0 })));
      await setMeta("catalogVersion", body.version);
    } else if (shopChanged) {
      await tillDb.products.clear();
      await setMeta("catalogVersion", "");
    } else {
      await tillDb.products.toCollection().modify((p) => {
        p.onHand = body.stock[p.id] ?? 0;
      });
    }
    await setMeta("orgId", body.orgId);
    await setMeta("branchId", body.branchId);
    await setMeta("branches", JSON.stringify(body.branches ?? []));
    await setMeta("registered", body.device.registered ? "1" : "0");
    await setMeta("deviceName", body.device.name ?? "");
    await setMeta("cashier", body.cashier);
    await setMeta("role", body.role ?? "");
    await setMeta("realRole", body.realRole ?? body.role ?? "");
    await setMeta("actingAs", body.actingAs ?? "");
    await setMeta("canRefund", body.canRefund ? "1" : "0");
    await setMeta("payments", JSON.stringify(body.payments ?? {}));
    await setMeta("receipt", JSON.stringify(body.receipt ?? { name: body.shopName ?? "My shop" }));
    await setMeta("mode", "live");
    await setMeta("auth", "ok");
    await setMeta("lastSyncAt", new Date().toISOString());
  });
  result.pulled = true;
  // Products changed between a "same version" answer and now: fetch them in full next time.
  if (!body.products && shopChanged) result.retry = true;
}

/**
 * Sync now: push waiting sales, then (unless `pull` is false) bring the
 * catalogue down. Safe to call as often as you like; if another tab or the
 * service worker is already syncing, this returns at once with `busy`.
 */
export async function syncNow(opts: { pull?: boolean } = {}): Promise<SyncResult> {
  const result: SyncResult = { ok: false, pushed: 0, rejected: 0, pulled: false, retry: false, auth: "ok" };
  if (!online()) {
    result.retry = true;
    return result;
  }
  const run = async () => {
    await publish(true);
    await setMeta("lastAttemptAt", new Date().toISOString());
    try {
      await push(result);
      if (opts.pull !== false) await pull(result);
      result.ok = true;
      await setMeta("lastError", "");
    } catch (e) {
      await setMeta("lastError", e instanceof Error ? e.message : "Sync failed");
    } finally {
      await publish(false);
    }
    return result;
  };
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  if (!locks) return run();
  return (await locks.request(LOCK, { ifAvailable: true }, async (lock) => (lock ? run() : { ...result, busy: true }))) as SyncResult;
}

/** Put sales the server turned down back in the queue, e.g. after the owner fixed the cause. */
export async function retryFailed(): Promise<number> {
  const n = await tillDb.sales.where("synced").equals(2).modify({ synced: 0, error: undefined });
  await publish(false);
  return n;
}

/** Older helpers, kept for callers that only need one half of a sync. */
export async function flushSales(): Promise<number> {
  const r = await syncNow({ pull: false });
  return r.pushed + r.rejected;
}

export async function refreshCatalog(): Promise<"ok" | "signed_out" | "offline"> {
  const r = await syncNow();
  if (r.pulled) return "ok";
  if (r.auth !== "ok") return "signed_out";
  return "offline";
}
