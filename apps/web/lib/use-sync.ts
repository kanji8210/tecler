"use client";
import { useCallback, useEffect, useState } from "react";
import { setMeta } from "./till-db";
import { announce, onSyncState, readState, retryFailed, syncNow, type SyncResult, type SyncState } from "./sync";

/** How often to look for price and stock changes when all is well. */
const PULL_EVERY = 2 * 60_000;
/** How often to check the queue when all is well (sales also push straight after checkout). */
const PUSH_EVERY = 30_000;
const BACKOFF_MIN = 5_000;
const BACKOFF_MAX = 5 * 60_000;

const EMPTY: SyncState = {
  syncing: false, pending: 0, failed: 0, otherShop: 0, oldestPendingAt: null, lastSyncAt: null, lastAttemptAt: null,
  lastError: null, auth: "none", registered: false, deviceName: null,
};

/** Running as an installed app (home screen or desktop), not a browser tab. */
export function isInstalled(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** Ask the service worker to finish sending sales even if the till is closed (Chrome on Android and desktop). */
async function registerBackgroundSync() {
  try {
    const reg = (await navigator.serviceWorker?.ready) as (ServiceWorkerRegistration & { sync?: { register(tag: string): Promise<void> } }) | undefined;
    await reg?.sync?.register("tecler-sync");
  } catch {
    // Not supported (Safari, Firefox): the page keeps retrying while it is open.
  }
}

let users = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let backoff = BACKOFF_MIN;
let lastPull = 0;
let stop: (() => void) | undefined;

async function tick(force = false) {
  clearTimeout(timer);
  if (!navigator.onLine) return; // the online event starts us again
  const pull = force || Date.now() - lastPull >= PULL_EVERY;
  const r = await syncNow({ pull });
  if (r.busy) return schedule(BACKOFF_MIN);
  if (r.pulled) lastPull = Date.now();
  if (r.ok) {
    backoff = BACKOFF_MIN;
    return schedule(Math.min(PUSH_EVERY, PULL_EVERY - (Date.now() - lastPull)));
  }
  if (r.auth !== "ok") return schedule(BACKOFF_MAX); // waiting on a sign-in; don't hammer the server
  schedule(backoff);
  backoff = Math.min(BACKOFF_MAX, backoff * 2);
}

function schedule(ms: number) {
  clearTimeout(timer);
  timer = setTimeout(() => void tick(), Math.max(1000, ms));
}

function start() {
  void setMeta("installed", isInstalled() ? "1" : "0");
  const now = () => {
    backoff = BACKOFF_MIN;
    void tick(true);
  };
  const visible = () => {
    if (document.visibilityState === "visible") now();
  };
  const fromWorker = (e: MessageEvent) => {
    if (e.data?.type === "tecler-sync") void tick();
  };
  window.addEventListener("online", now);
  document.addEventListener("visibilitychange", visible);
  navigator.serviceWorker?.addEventListener("message", fromWorker);
  void tick(true);
  stop = () => {
    clearTimeout(timer);
    window.removeEventListener("online", now);
    document.removeEventListener("visibilitychange", visible);
    navigator.serviceWorker?.removeEventListener("message", fromWorker);
  };
}

/** Push straight away, e.g. right after a sale is saved. */
export async function syncSoon(): Promise<SyncResult | undefined> {
  await announce();
  void registerBackgroundSync();
  if (!navigator.onLine) return undefined;
  const r = await syncNow({ pull: false });
  if (!r.ok && !r.busy) schedule(BACKOFF_MIN);
  return r;
}

/**
 * Keeps this device in sync while the component is mounted: on start, when the
 * internet comes back, when the till comes to the front, every 30 seconds for
 * waiting sales and every 2 minutes for prices and stock, backing off up to 5
 * minutes while the server can't be reached. Several components (or tabs) can use
 * it at once; only one sync runs at a time.
 */
export function useSync() {
  const [state, setState] = useState<SyncState>(EMPTY);
  const [online, setOnline] = useState(true);

  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    const unsubscribe = onSyncState(setState);
    void readState().then(setState);
    if (users++ === 0) start();
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
      unsubscribe();
      if (--users === 0) stop?.();
    };
  }, []);

  const sync = useCallback(async () => {
    backoff = BACKOFF_MIN;
    const r = await syncNow();
    if (r.pulled) lastPull = Date.now();
    return r;
  }, []);

  const retry = useCallback(async () => {
    await retryFailed();
    return syncNow({ pull: false });
  }, []);

  return { state, online, sync, retry };
}
