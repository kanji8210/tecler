"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { CloudOff, RefreshCw, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { kes } from "@/lib/utils";
import { tillDb, type QueuedSale } from "@/lib/till-db";
import type { SyncState } from "@/lib/sync";

/** "just now", "4 min ago", "3 h ago", or the date. */
export function ago(iso: string | null): string {
  if (!iso) return "never";
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(iso).toLocaleString("en-KE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/**
 * The one line that tells the cashier what is wrong with syncing, if anything,
 * and what to do. Selling always carries on.
 */
export function SyncBanner({ state, online, live }: { state: SyncState; online: boolean; live: boolean }) {
  if (!live) return null;
  const waiting = state.pending > 0 ? ` ${state.pending} sale${state.pending === 1 ? "" : "s"} will be sent after that.` : "";
  let text: React.ReactNode = null;
  let tone = "bg-amber/20 text-ink";
  if (state.auth === "revoked") {
    tone = "bg-red-100 text-red-900";
    text = <>This device was removed from the shop, so it can't send sales or get price changes. Ask the owner to allow it again under Settings, Tills.</>;
  } else if (state.auth === "expired") {
    text = <>You've been signed out. Keep selling; <Link href="/sign-in?next=/till" className="font-semibold underline">sign in again</Link> when you're online to send sales.{waiting}</>;
  } else if (state.auth === "suspended") {
    tone = "bg-red-100 text-red-900";
    text = <>TECLER has paused this shop, so sales can&apos;t be sent for now. Sales you make stay saved on this device and go through once the shop is back on. The owner should contact TECLER.{waiting}</>;
  } else if (state.auth === "denied") {
    tone = "bg-red-100 text-red-900";
    text = <>This account can no longer use the till. Ask the owner to check your access.</>;
  } else if (state.failed > 0) {
    tone = "bg-red-100 text-red-900";
    text = <>{state.failed} sale{state.failed === 1 ? " was" : "s were"} turned down by the server. Open the sync status to see why.</>;
  } else if (!online && state.pending > 0) {
    text = <>Offline. {state.pending} sale{state.pending === 1 ? " is" : "s are"} saved on this device and will be sent when the internet is back.</>;
  } else if (!state.registered && state.auth === "ok") {
    text = <>This device isn't set up as a till yet. <Link href="/till/setup" className="font-semibold underline">Set it up</Link> so the owner can see it and it works offline.</>;
  }
  if (!text) return null;
  return <p role="status" className={`px-4 py-2 text-sm ${tone}`}>{text}</p>;
}

/** Sync details: what's waiting, what failed and why, and buttons to sync or retry. */
export function SyncPanel({ state, online, onSync, onRetry, onClose }: { state: SyncState; online: boolean; onSync: () => Promise<unknown>; onRetry: () => Promise<unknown>; onClose: () => void }) {
  const [failed, setFailed] = useState<QueuedSale[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void tillDb.sales.where("synced").equals(2).reverse().sortBy("soldAt").then(setFailed);
  }, [state.failed, state.lastAttemptAt]);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Sync status" className="fixed inset-0 z-40 grid place-items-center bg-black/50 p-4">
      <div className="flex max-h-[90dvh] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-2xl bg-white p-5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-bold">Sync status</h2>
          <Button size="sm" variant="outline" onClick={onClose} aria-label="Close"><X size={16} /></Button>
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted">Connection</dt><dd>{online ? "Online" : "Offline"}</dd>
          <dt className="text-muted">This till</dt><dd>{state.deviceName || (state.registered ? "Registered" : "Not set up")}</dd>
          <dt className="text-muted">Waiting to send</dt><dd>{state.pending}{state.oldestPendingAt && state.pending > 0 ? `, oldest ${ago(state.oldestPendingAt)}` : ""}</dd>
          <dt className="text-muted">Turned down</dt><dd>{state.failed}</dd>
          {state.otherShop > 0 && (<><dt className="text-muted">For another shop</dt><dd>{state.otherShop} (sent when someone from that shop signs in here)</dd></>)}
          <dt className="text-muted">Last synced</dt><dd>{ago(state.lastSyncAt)}</dd>
          {state.lastError && (<><dt className="text-muted">Last problem</dt><dd>{state.lastError}</dd></>)}
        </dl>

        <div className="flex flex-wrap gap-2">
          <Button onClick={() => run(onSync)} disabled={busy || !online || state.syncing}>
            <RefreshCw size={16} aria-hidden="true" className={state.syncing ? "animate-spin" : ""} />{state.syncing ? "Syncing…" : "Sync now"}
          </Button>
          {state.failed > 0 && (
            <Button variant="outline" onClick={() => run(onRetry)} disabled={busy || !online}><RotateCcw size={16} aria-hidden="true" />Try turned-down sales again</Button>
          )}
          {!online && <p className="flex items-center gap-1.5 text-sm text-muted"><CloudOff size={16} aria-hidden="true" />Sales keep saving on this device.</p>}
        </div>

        {failed.length > 0 && (
          <section aria-label="Turned down sales" className="flex flex-col gap-2">
            <h3 className="font-semibold">Turned down by the server</h3>
            <ul className="flex flex-col gap-2 text-sm">
              {failed.map((s) => (
                <li key={s.id} className="rounded-lg border border-line p-2">
                  <p className="font-medium">{kes(s.total)} · {new Date(s.soldAt).toLocaleString("en-KE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</p>
                  <p className="text-red-800">{s.error ?? "No reason given"}</p>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted">These sales stay on this device until they go through. Fix the cause (for example, give the cashier access to this branch), then try again.</p>
          </section>
        )}
      </div>
    </div>
  );
}
