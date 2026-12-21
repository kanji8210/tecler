/// <reference lib="esnext" />
/// <reference lib="webworker" />
import { defaultCache } from "@serwist/turbopack/worker";
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist";
import { Serwist } from "serwist";
import { syncNow } from "../lib/sync";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: defaultCache,
  fallbacks: {
    entries: [{ url: "/~offline", matcher: ({ request }) => request.destination === "document" }],
  },
});

serwist.addEventListeners();

/**
 * Background Sync: the till registers "tecler-sync" after each sale. The browser
 * fires this when the device is back online, even if the till tab was closed, so
 * sales made offline still reach the server. Throwing asks the browser to retry later.
 */
interface SyncEvent extends ExtendableEvent {
  readonly tag: string;
}

self.addEventListener("sync", (event) => {
  const e = event as SyncEvent;
  if (e.tag !== "tecler-sync") return;
  e.waitUntil(
    (async () => {
      // If an open till is already syncing, the shared lock makes this return "busy".
      const r = await syncNow({ pull: false });
      if (!r.ok && !r.busy && r.retry) throw new Error("Sales still waiting; try again later");
      for (const c of await self.clients.matchAll({ type: "window" })) c.postMessage({ type: "tecler-sync" });
    })(),
  );
});
