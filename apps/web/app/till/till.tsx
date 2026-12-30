"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Camera, Clock, LogOut, Minus, Plus, Printer, RefreshCw, Settings, Trash2, Wallet, Wifi, WifiOff } from "lucide-react";
import { computeSaleTotals, type SaleLine } from "@tecler/core";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Wordmark } from "@/components/wordmark";
import { kes } from "@/lib/utils";
import { CameraScanner, cameraScanSupported } from "@/components/camera-scanner";
import { authClient } from "@/lib/auth-client";
import {
  DEMO_PRODUCTS, deviceId, getMeta, getPaymentOptions, getPrintSettings, getReceiptHead, setMeta, tillDb,
  type CachedProduct, type PaymentOptions, type PrintSettings, type QueuedSale, type ReceiptHead, type TenderPayment,
} from "@/lib/till-db";
import { readState, syncNow } from "@/lib/sync";
import { syncSoon, useSync } from "@/lib/use-sync";
import { SyncBanner, SyncPanel, ago } from "./sync-panel";
import { Checkout } from "./checkout";
import { PrintArea, Receipt } from "./receipt";
import { CloseShift, OpenShift, ZReport, ZReportDialog, fetchShift, type Shift } from "./shift";

type PrintJob = { kind: "receipt"; sale: QueuedSale; reprint: boolean } | { kind: "z"; shift: Shift };

interface CartLine {
  product: CachedProduct;
  quantity: number;
}

const PIN_RE = /^[AP]\d{9}[A-Z]$/i;
const ROLE_LABEL: Record<string, string> = { owner: "Owner", manager: "Manager", supervisor: "Supervisor", cashier: "Cashier", stock_clerk: "Stock clerk", accountant: "Accountant" };

export function Till() {
  const { state: sync, online, sync: syncAll, retry } = useSync();
  const [syncOpen, setSyncOpen] = useState(false);
  const [mode, setMode] = useState<"live" | "demo">("demo");
  // False until the device's data is read, so a live till doesn't flash "Demo mode" on start.
  const [loaded, setLoaded] = useState(false);
  const [products, setProducts] = useState<CachedProduct[]>([]);
  const [query, setQuery] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const pending = sync.pending;
  const [buyerPin, setBuyerPin] = useState("");
  const [checkout, setCheckout] = useState<{ branchId: string; options: PaymentOptions } | null>(null);
  const [message, setMessage] = useState("");
  const scanRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [cashier, setCashier] = useState("");
  const [role, setRole] = useState("");
  const [realRole, setRealRole] = useState("");
  const [actingAs, setActingAs] = useState("");
  const [head, setHead] = useState<ReceiptHead | null>(null);
  const [print, setPrint] = useState<PrintSettings>({ paper: 80, autoPrint: false });
  const [lastSale, setLastSale] = useState<QueuedSale | null>(null);
  const [job, setJob] = useState<PrintJob | null>(null);
  const [camera, setCamera] = useState(false);
  const [canCamera, setCanCamera] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // undefined: not checked yet; null: no open shift; "skipped": selling without one for now.
  const [shift, setShift] = useState<Shift | null | undefined | "skipped">(undefined);
  const [closing, setClosing] = useState(false);
  const [zShift, setZShift] = useState<Shift | null>(null);
  const [device, setDevice] = useState("");
  const printed = useRef(new Set<string>());

  /** Print a sale's receipt; a second print of the same sale is marked as a copy. */
  function printReceipt(sale: QueuedSale) {
    const reprint = printed.current.has(sale.id);
    printed.current.add(sale.id);
    setJob({ kind: "receipt", sale, reprint });
  }

  const loadLocal = useCallback(async () => {
    const live = (await getMeta("mode")) === "live";
    setMode(live ? "live" : "demo");
    setProducts(live ? await tillDb.products.orderBy("name").toArray() : DEMO_PRODUCTS);
    setCashier(live ? ((await getMeta("cashier")) ?? "") : "");
    setRole(live ? ((await getMeta("role")) ?? "") : "");
    setRealRole(live ? ((await getMeta("realRole")) ?? "") : "");
    setActingAs(live ? ((await getMeta("actingAs")) ?? "") : "");
    setHead(live ? await getReceiptHead() : { name: "Demo shop", legalName: null, kraPin: null, vatRegistered: true, address: null, phone: null, email: null, receiptFooter: "Thank you for shopping with us" });
    setPrint(await getPrintSettings());
    const last = await tillDb.sales.orderBy("soldAt").last();
    setLastSale(last ?? null);
    setLoaded(true);
  }, []);

  /** Print whatever is in the print area once it has rendered, then clear it. */
  useEffect(() => {
    if (!job) return;
    const done = () => setJob(null);
    window.addEventListener("afterprint", done, { once: true });
    const t = window.setTimeout(() => window.print(), 50);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("afterprint", done);
    };
  }, [job]);

  async function savePrint(next: PrintSettings) {
    setPrint(next);
    await setMeta("print", JSON.stringify(next));
  }

  async function pushNow(): Promise<number> {
    await syncNow({ pull: false });
    return (await readState()).pending;
  }

  async function signOut() {
    if (pending > 0 && !window.confirm(`${pending} sale${pending === 1 ? " hasn't" : "s haven't"} been sent yet. They stay on this device and are sent the next time someone from this shop signs in here. Sign out anyway?`)) return;
    await authClient.signOut();
    await tillDb.meta.put({ key: "mode", value: "demo" });
    router.push("/sign-in");
  }

  useEffect(() => {
    setCanCamera(cameraScanSupported());
    (async () => {
      setDevice(await deviceId());
      await loadLocal();
    })();
  }, [loadLocal]);

  // Each successful sync may bring new products, prices, stock or a new sign-in: reload from the device.
  useEffect(() => {
    if (sync.lastSyncAt) void loadLocal();
  }, [sync.lastSyncAt, loadLocal]);

  // Ask about the shift once, when the till starts online. A till that started
  // offline sells without one and never pops the question mid-sale when the
  // internet comes back; "Start shift" in the header is there for that.
  const askedShift = useRef(false);
  useEffect(() => {
    if (askedShift.current || sync.syncing || shift !== undefined) return;
    if (mode === "live" && sync.auth === "ok" && sync.lastSyncAt && online) {
      askedShift.current = true;
      void fetchShift().then((s) => setShift(s === "unavailable" ? "skipped" : s));
    } else if (sync.lastAttemptAt || !online) {
      setShift((s) => (s === undefined ? "skipped" : s));
    }
  }, [mode, sync.auth, sync.lastSyncAt, sync.lastAttemptAt, sync.syncing, online, shift]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return products.slice(0, 24);
    return products.filter((p) => p.name.toLowerCase().includes(q) || p.barcode === q).slice(0, 24);
  }, [products, query]);

  const lines: SaleLine[] = cart.map((c) => ({
    itemCode: c.product.itemCode,
    classCode: c.product.classCode,
    name: c.product.name,
    unitPrice: c.product.unitPrice,
    quantity: c.quantity,
    taxType: c.product.taxType,
  }));
  const totals = computeSaleTotals(lines);

  function add(p: CachedProduct) {
    setMessage("");
    setCart((prev) => {
      const i = prev.findIndex((c) => c.product.id === p.id);
      if (i === -1) return [...prev, { product: p, quantity: 1 }];
      return prev.map((c, j) => (j === i ? { ...c, quantity: c.quantity + 1 } : c));
    });
  }

  function changeQty(id: string, delta: number) {
    setCart((prev) => prev.flatMap((c) => (c.product.id !== id ? [c] : c.quantity + delta <= 0 ? [] : [{ ...c, quantity: c.quantity + delta }])));
  }

  /** USB and Bluetooth scanners type the barcode and press Enter. */
  function onScan(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    // A held key, and some scanners, send Enter again and again: one press is one scan.
    if (e.repeat) return;
    const code = query.trim();
    const hit = products.find((p) => p.barcode === code);
    if (hit) {
      add(hit);
      setQuery("");
    } else if (results.length === 1) {
      add(results[0]!);
      setQuery("");
    } else {
      setMessage(`No product with barcode ${code}`);
    }
  }

  /** A code read by the camera: add the product, or say it isn't known. */
  function onCameraCode(code: string) {
    const hit = products.find((p) => p.barcode === code);
    if (hit) add(hit);
    else setMessage(`No product with barcode ${code}`);
  }

  async function openCheckout() {
    if (cart.length === 0) return;
    if (buyerPin && !PIN_RE.test(buyerPin)) {
      setMessage("Buyer KRA PIN should look like A123456789B");
      return;
    }
    setMessage("");
    const branchId = (await getMeta("branchId")) ?? "00000000-0000-0000-0000-000000000000";
    setCheckout({ branchId, options: await getPaymentOptions() });
  }

  async function complete(payments: TenderPayment[]) {
    if (!checkout) return;
    const { branchId } = checkout;
    const id = crypto.randomUUID();
    const saved: QueuedSale = {
      id,
      branchId,
      soldAt: new Date().toISOString(),
      buyerPin: buyerPin ? buyerPin.toUpperCase() : null,
      lines: cart.map((c) => ({
        productId: mode === "live" ? c.product.id : null,
        itemCode: c.product.itemCode,
        classCode: c.product.classCode,
        name: c.product.name,
        unitPrice: c.product.unitPrice,
        quantity: c.quantity,
        taxType: c.product.taxType,
      })),
      payments,
      total: totals.total,
      synced: mode === "demo" ? 1 : 0,
      demo: mode === "demo",
      cashier: cashier || undefined,
      orgId: mode === "live" ? (await getMeta("orgId")) : undefined,
    };
    await tillDb.sales.add(saved);
    setLastSale(saved);
    if (print.autoPrint) printReceipt(saved);
    setCart([]);
    setBuyerPin("");
    setCheckout(null);
    const change = payments.reduce((sum, p) => sum + (p.change ?? 0), 0);
    setMessage(`Sale saved: ${kes(totals.total)}${change > 0 ? `. Change ${kes(change)}` : ""}${online ? "" : " (will sync when online)"}`);
    void syncSoon();
    scanRef.current?.focus();
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 bg-teal-deep px-4 py-3 text-white">
        {role && role !== "cashier" ? <Link href="/app" aria-label="Back office"><Wordmark size={22} light /></Link> : <Wordmark size={22} light />}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          {actingAs && realRole && (
            // Working as a lower role (e.g. a supervisor covering a till): one tap back to their own.
            <form action="/api/act-as" method="post" className="flex items-center gap-2">
              <input type="hidden" name="role" value="" />
              <span className="rounded bg-white/15 px-2 py-0.5">Working as {ROLE_LABEL[actingAs] ?? actingAs}</span>
              <button type="submit" disabled={!online} className="rounded bg-amber px-2 py-0.5 font-semibold text-teal-deep disabled:opacity-50">
                Back to {ROLE_LABEL[realRole] ?? realRole}
              </button>
            </form>
          )}
          {loaded && mode === "demo" && <span className="rounded bg-amber px-2 py-0.5 font-semibold text-teal-deep">Demo mode</span>}
          {cashier && <span>{cashier}</span>}
          <button
            type="button"
            onClick={() => setSyncOpen(true)}
            title={`Last synced ${ago(sync.lastSyncAt)}`}
            className={`flex min-h-9 items-center gap-1.5 rounded-lg px-2 hover:bg-white/10 ${sync.failed > 0 ? "bg-red-700/60" : ""}`}
          >
            {sync.syncing ? <RefreshCw size={16} aria-hidden="true" className="animate-spin" /> : online ? <Wifi size={16} aria-hidden="true" /> : <WifiOff size={16} aria-hidden="true" />}
            {online ? "Online" : "Offline"} · {pending} to sync{sync.failed > 0 ? ` · ${sync.failed} failed` : ""}
          </button>
          {mode === "live" && shift && shift !== "skipped" && (
            <button type="button" onClick={() => setClosing(true)} className="flex min-h-9 items-center gap-1.5 rounded-lg bg-white/10 px-3 hover:bg-white/20">
              <Clock size={16} aria-hidden="true" />End shift {shift.number}
            </button>
          )}
          {mode === "live" && shift === "skipped" && online && (
            <button type="button" onClick={() => setShift(null)} className="flex min-h-9 items-center gap-1.5 rounded-lg bg-white/10 px-3 hover:bg-white/20">
              <Clock size={16} aria-hidden="true" />Start shift
            </button>
          )}
          <button type="button" onClick={() => setSettingsOpen((v) => !v)} aria-expanded={settingsOpen} aria-label="Printer settings" className="grid min-h-9 min-w-9 place-items-center rounded-lg hover:bg-white/10">
            <Settings size={18} aria-hidden="true" />
          </button>
          {mode === "live" && (
            <button type="button" onClick={signOut} className="flex min-h-9 items-center gap-1.5 rounded-lg px-2 hover:bg-white/10">
              <LogOut size={16} aria-hidden="true" />Sign out
            </button>
          )}
          {loaded && mode === "demo" && <Link href="/sign-in?next=/till/setup" className="underline">Sign in</Link>}
        </div>
      </header>

      <SyncBanner state={sync} online={online} live={mode === "live"} />

      {settingsOpen && (
        <section aria-label="Printer settings" className="flex flex-wrap items-end gap-4 border-b border-line bg-white px-4 py-3 text-sm">
          <div className="flex flex-col gap-1">
            <Label htmlFor="paper" className="text-xs">Receipt paper</Label>
            <select id="paper" value={print.paper} onChange={(e) => savePrint({ ...print, paper: Number(e.target.value) === 58 ? 58 : 80 })} className="min-h-10 rounded-lg border border-line bg-white px-3">
              <option value={80}>80mm (counter printer)</option>
              <option value={58}>58mm (small or Bluetooth printer)</option>
            </select>
          </div>
          <label className="flex min-h-10 items-center gap-2">
            <input type="checkbox" checked={print.autoPrint} onChange={(e) => savePrint({ ...print, autoPrint: e.target.checked })} className="size-4" />
            Print a receipt after every sale
          </label>
          <Button size="sm" variant="outline" onClick={() => setJob({ kind: "receipt", sale: { id: "00000000-0000-4000-8000-000000000000", branchId: "", soldAt: new Date().toISOString(), lines: [{ itemCode: "", classCode: "", name: "Test print", unitPrice: 1, quantity: 1, taxType: "B" }], payments: [{ method: "cash", amount: 1 }], total: 1, synced: 1, cashier }, reprint: false })}>
            <Printer size={16} aria-hidden="true" />Test print
          </Button>
          <p className="basis-full text-xs text-muted">These settings are kept on this device. Choose the receipt printer in the print window the first time; the browser remembers it.</p>
        </section>
      )}

      <div className="flex flex-1 flex-wrap">
        <section className="flex min-w-0 flex-[999_1_480px] flex-col gap-4 p-4" aria-label="Products">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="scan">Scan a barcode or search</Label>
            <div className="flex gap-2">
              <Input id="scan" ref={scanRef} autoFocus value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={onScan} placeholder="Scan, or type a product name" />
              {canCamera && (
                <Button variant="outline" onClick={() => setCamera(true)} aria-label="Scan with camera"><Camera size={18} aria-hidden="true" /><span className="hidden sm:inline">Camera</span></Button>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {results.map((p) => (
              <button key={p.id} type="button" onClick={() => add(p)} className="flex min-h-24 flex-col items-start justify-between rounded-xl border border-line bg-white p-3 text-left hover:border-teal focus-visible:outline-2 focus-visible:outline-teal">
                <span className="text-sm font-semibold">{p.name}</span>
                <span className="font-display text-lg font-bold text-teal">{kes(p.unitPrice)}</span>
              </button>
            ))}
            {results.length === 0 && <p className="col-span-full text-sm text-muted">No products match.</p>}
          </div>
        </section>

        <aside className="flex w-full flex-col gap-4 border-l border-line bg-white p-4 lg:w-[380px]" aria-label="Current sale">
          <h1 className="font-display text-xl font-bold">Current sale</h1>
          <ul className="flex flex-1 flex-col gap-2 overflow-y-auto">
            {cart.length === 0 && <li className="text-sm text-muted">Scan or tap a product to start.</li>}
            {cart.map((c) => (
              <li key={c.product.id} className="flex items-center gap-2 rounded-lg border border-line p-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{c.product.name}</p>
                  <p className="text-xs text-muted">{kes(c.product.unitPrice)} · tax {c.product.taxType}</p>
                </div>
                <Button size="sm" variant="outline" aria-label={`One less ${c.product.name}`} onClick={() => changeQty(c.product.id, -1)}>
                  {c.quantity === 1 ? <Trash2 size={16} /> : <Minus size={16} />}
                </Button>
                <span className="w-6 text-center font-semibold">{c.quantity}</span>
                <Button size="sm" variant="outline" aria-label={`One more ${c.product.name}`} onClick={() => changeQty(c.product.id, 1)}>
                  <Plus size={16} />
                </Button>
              </li>
            ))}
          </ul>

          <dl className="grid grid-cols-2 gap-1 text-sm">
            <dt className="text-muted">Before tax</dt><dd className="text-right">{kes(totals.totalTaxable)}</dd>
            <dt className="text-muted">VAT</dt><dd className="text-right">{kes(totals.totalTax)}</dd>
            <dt className="font-display text-xl font-bold">Total</dt><dd className="text-right font-display text-xl font-bold">{kes(totals.total)}</dd>
          </dl>

          <div className="flex flex-col gap-1"><Label htmlFor="pin" className="text-xs">Buyer KRA PIN (optional)</Label><Input id="pin" value={buyerPin} onChange={(e) => setBuyerPin(e.target.value)} placeholder="A123456789B" /></div>

          {message && <p role="status" className="text-sm text-teal">{message}</p>}

          <Button size="lg" disabled={cart.length === 0} onClick={openCheckout}><Wallet size={18} aria-hidden="true" />Charge {kes(totals.total)}</Button>
          {lastSale && (
            <Button variant="outline" onClick={() => printReceipt(lastSale)}>
              <Printer size={18} aria-hidden="true" />Print last receipt ({kes(lastSale.total)})
            </Button>
          )}
          <p className="text-xs text-muted">Cash, M-Pesa, card or Pesapal. Use Mixed to combine several on one sale.</p>
        </aside>
      </div>

      {checkout && (
        <Checkout
          total={totals.total}
          online={online}
          live={mode === "live"}
          branchId={checkout.branchId}
          options={checkout.options}
          onComplete={complete}
          onClose={() => setCheckout(null)}
        />
      )}

      {syncOpen && <SyncPanel state={sync} online={online} onSync={syncAll} onRetry={retry} onClose={() => setSyncOpen(false)} />}

      {camera && <CameraScanner continuous onCode={onCameraCode} onClose={() => { setCamera(false); scanRef.current?.focus(); }} />}

      {mode === "live" && online && shift === null && (
        <OpenShift deviceId={device} onOpened={(s) => setShift(s)} onSkip={() => setShift("skipped")} />
      )}
      {closing && shift && shift !== "skipped" && (
        <CloseShift
          shift={shift}
          pending={pending}
          flush={pushNow}
          onClose={() => setClosing(false)}
          onClosed={(s) => { setClosing(false); setZShift(s); setShift("skipped"); }}
        />
      )}
      {zShift && <ZReportDialog shift={zShift} onPrint={() => setJob({ kind: "z", shift: zShift })} onClose={() => setZShift(null)} />}

      {job && (
        <PrintArea paper={print.paper}>
          {job.kind === "receipt" ? <Receipt sale={job.sale} head={head} paper={print.paper} reprint={job.reprint} /> : <ZReport shift={job.shift} head={head} paper={print.paper} />}
        </PrintArea>
      )}
    </div>
  );
}
