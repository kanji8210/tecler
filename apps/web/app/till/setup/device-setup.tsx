"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Check, Download, HardDrive, MonitorSmartphone, Share, ShoppingCart, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { Wordmark } from "@/components/wordmark";
import { deviceId, getMeta, tillDb } from "@/lib/till-db";
import { syncNow } from "@/lib/sync";
import { useSync } from "@/lib/use-sync";
import { canPromptInstall, dataIsKept, detectPlatform, isInstalled, keepDataOnDevice, onInstallChange, promptInstall, type Platform } from "@/lib/install";
import { ago } from "../sync-panel";

const DEFAULT_NAMES: Record<Platform, string> = {
  android: "Android till",
  ios: "iPad till",
  windows: "Counter PC",
  mac: "Mac till",
  linux: "Counter PC",
  other: "Till",
};

function Step({ n, done, title, icon, children }: { n: number; done: boolean; title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="flex gap-4">
      <span aria-hidden="true" className={`grid size-9 shrink-0 place-items-center rounded-full font-semibold ${done ? "bg-teal text-white" : "border border-line bg-white text-muted"}`}>
        {done ? <Check size={18} /> : n}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2 pb-6">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold">{icon}{title}<span className="sr-only">{done ? " (done)" : ""}</span></h2>
        {children}
      </div>
    </li>
  );
}

/**
 * Set up this device as a till: sign in, give it a name and branch, download the
 * shop's products to the device, install the app and keep its data safe. After
 * this the till opens and sells with no internet and syncs on its own.
 */
export function DeviceSetup() {
  const { state, online, sync } = useSync();
  const [platform, setPlatform] = useState<Platform>("other");
  const [installed, setInstalled] = useState(false);
  const [promptable, setPromptable] = useState(false);
  const [kept, setKept] = useState(false);
  const [branches, setBranches] = useState<{ id: string; name: string }[]>([]);
  const [branchId, setBranchId] = useState("");
  const [name, setName] = useState("");
  const [products, setProducts] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const signedIn = state.auth === "ok" && !!state.lastSyncAt;

  const load = useCallback(async () => {
    setProducts(await tillDb.products.count());
    try {
      setBranches(JSON.parse((await getMeta("branches")) ?? "[]"));
    } catch {
      setBranches([]);
    }
    setBranchId((b) => b || "");
    const current = await getMeta("branchId");
    if (current) setBranchId((b) => b || current);
    const dn = await getMeta("deviceName");
    if (dn) setName((v) => v || dn);
  }, []);

  useEffect(() => {
    const p = detectPlatform();
    setPlatform(p);
    setName((v) => v || DEFAULT_NAMES[p]);
    setInstalled(isInstalled());
    setPromptable(canPromptInstall());
    void dataIsKept().then(setKept);
    return onInstallChange(() => {
      setPromptable(canPromptInstall());
      setInstalled(isInstalled());
    });
  }, []);

  useEffect(() => {
    void load();
  }, [load, state.lastSyncAt]);

  async function register(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/sync/device", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId: await deviceId(), name, branchId, platform, installed: isInstalled() }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(body.error ?? "Couldn't register this device. Check the internet and try again.");
        return;
      }
      await syncNow();
      await load();
    } catch {
      setError("No internet connection. Connect once to set up the till; after that it works offline.");
    } finally {
      setBusy(false);
    }
  }

  async function install() {
    const ok = await promptInstall();
    if (ok) setInstalled(true);
    setKept(await keepDataOnDevice());
  }

  const ready = signedIn && state.registered && products > 0;

  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col gap-6 p-6">
      <header className="flex items-center justify-between">
        <Wordmark size={26} />
        <span className="text-sm text-muted">{online ? "Online" : "Offline"}</span>
      </header>
      <div>
        <h1 className="font-display text-3xl font-bold">Set up this device as a till</h1>
        <p className="mt-1 text-muted">Do this once on each phone, tablet or computer you sell from. After setup the till opens and sells with no internet, keeps every sale on the device, and sends them to your shop when the connection is back.</p>
      </div>

      <Card>
        <ol className="flex flex-col">
          <Step n={1} done={signedIn} title="Sign in to your shop" icon={<UserRound size={18} aria-hidden="true" />}>
            {signedIn ? (
              <p className="text-sm text-muted">Signed in. Last synced {ago(state.lastSyncAt)}.</p>
            ) : state.auth === "revoked" ? (
              <p className="text-sm text-red-800">This device was removed from the shop. The owner can allow it again under Settings, Tills.</p>
            ) : (
              <>
                <p className="text-sm text-muted">{state.auth === "expired" ? "Your sign-in has expired." : "New here? Create your shop first. Staff sign in with the account the owner made for them."}</p>
                <div className="flex flex-wrap gap-2">
                  <Button asChild><Link href="/sign-in?next=/till/setup">Sign in</Link></Button>
                  {state.auth !== "expired" && <Button variant="outline" asChild><Link href="/sign-up">Create your shop</Link></Button>}
                </div>
              </>
            )}
          </Step>

          <Step n={2} done={signedIn && state.registered} title="Name this till" icon={<MonitorSmartphone size={18} aria-hidden="true" />}>
            {!signedIn ? (
              <p className="text-sm text-muted">Sign in first.</p>
            ) : (
              <form onSubmit={register} className="flex flex-col gap-3">
                <p className="text-sm text-muted">{state.registered ? `Registered as "${state.deviceName}". You can rename it or move it to another branch.` : "The name shows in the back office, so you can tell your tills apart and see which one hasn't synced."}</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="device-name">Till name</Label>
                    <Input id="device-name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} placeholder="e.g. Front counter" />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="device-branch">Branch</Label>
                    <select id="device-branch" value={branchId} onChange={(e) => setBranchId(e.target.value)} required className="min-h-11 rounded-lg border border-line bg-white px-3">
                      <option value="" disabled>Pick a branch</option>
                      {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                  </div>
                </div>
                {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
                <div><Button type="submit" disabled={busy || !online}>{busy ? "Saving…" : state.registered ? "Save changes" : "Register this till"}</Button></div>
              </form>
            )}
          </Step>

          <Step n={3} done={ready} title="Download your products" icon={<Download size={18} aria-hidden="true" />}>
            <p className="text-sm text-muted">
              {products > 0 ? `${products} product${products === 1 ? "" : "s"} with prices and stock are on this device.` : signedIn ? "No products on this device yet. Add products in the back office, then download them here." : "Comes down automatically after you sign in."}
              {" "}New prices and stock come down every few minutes while online.
            </p>
            {signedIn && (
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => void sync()} disabled={!online || state.syncing}>{state.syncing ? "Downloading…" : "Download again"}</Button>
                {products === 0 && <Button variant="outline" size="sm" asChild><Link href="/app/products">Add products</Link></Button>}
              </div>
            )}
          </Step>

          <Step n={4} done={installed} title="Install the app" icon={<HardDrive size={18} aria-hidden="true" />}>
            {installed ? (
              <p className="text-sm text-muted">Installed. Open TECLER from the home screen or app list, even with no internet.</p>
            ) : promptable ? (
              <>
                <p className="text-sm text-muted">Puts TECLER on the home screen or desktop. It opens full screen and starts without internet.</p>
                <div><Button onClick={install}><Download size={16} aria-hidden="true" />Install TECLER</Button></div>
              </>
            ) : platform === "ios" ? (
              <p className="text-sm text-muted">In Safari, tap <Share size={14} aria-label="Share" className="inline" /> Share, then <strong>Add to Home Screen</strong>. Open TECLER from the home screen from then on.</p>
            ) : (
              <p className="text-sm text-muted">Open your browser menu and choose <strong>Install app</strong> or <strong>Add to Home screen</strong>. Use Chrome or Edge for the best offline support. You can also keep using the till in a browser tab; it still works offline once opened here.</p>
            )}
          </Step>

          <Step n={5} done={kept} title="Keep sales safe on this device" icon={<HardDrive size={18} aria-hidden="true" />}>
            {kept ? (
              <p className="text-sm text-muted">The browser won't clear the till's data to free up space.</p>
            ) : (
              <>
                <p className="text-sm text-muted">Asks the browser never to clear the till&apos;s data when the device is low on space, so unsent sales can&apos;t be lost.</p>
                <div><Button variant="outline" size="sm" onClick={async () => setKept(await keepDataOnDevice())}>Keep data on this device</Button></div>
              </>
            )}
          </Step>
        </ol>
        <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
          <Button size="lg" asChild><Link href="/till"><ShoppingCart size={18} aria-hidden="true" />{ready ? "Open the till" : "Open the till anyway"}</Link></Button>
          {signedIn && <Button size="lg" variant="outline" asChild><Link href="/app">Back office</Link></Button>}
          {!ready && <p className="basis-full text-sm text-muted">The till works without these steps too, but only a set-up till sells offline from your real products.</p>}
        </div>
      </Card>
    </main>
  );
}
