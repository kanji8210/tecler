"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Minus, Plus, Trash2, Wallet, Wifi, WifiOff } from "lucide-react";
import { computeSaleTotals, type SaleLine } from "@tecler/core";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Wordmark } from "@/components/wordmark";
import { kes } from "@/lib/utils";
import { DEMO_PRODUCTS, flushSales, getMeta, getPaymentOptions, refreshCatalog, tillDb, type CachedProduct, type PaymentOptions, type TenderPayment } from "@/lib/till-db";
import { Checkout } from "./checkout";

interface CartLine {
  product: CachedProduct;
  quantity: number;
}

const PIN_RE = /^[AP]\d{9}[A-Z]$/i;

export function Till() {
  const [online, setOnline] = useState(true);
  const [mode, setMode] = useState<"live" | "demo">("demo");
  const [products, setProducts] = useState<CachedProduct[]>([]);
  const [query, setQuery] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [pending, setPending] = useState(0);
  const [buyerPin, setBuyerPin] = useState("");
  const [checkout, setCheckout] = useState<{ branchId: string; options: PaymentOptions } | null>(null);
  const [message, setMessage] = useState("");
  const scanRef = useRef<HTMLInputElement>(null);

  const loadLocal = useCallback(async () => {
    const live = (await getMeta("mode")) === "live";
    setMode(live ? "live" : "demo");
    setProducts(live ? await tillDb.products.orderBy("name").toArray() : DEMO_PRODUCTS);
    setPending(await tillDb.sales.where("synced").equals(0).count());
  }, []);

  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);

    (async () => {
      await loadLocal();
      const r = await refreshCatalog();
      if (r === "signed_out") await tillDb.meta.put({ key: "mode", value: "demo" });
      await loadLocal();
    })();

    const timer = setInterval(async () => {
      await flushSales();
      setPending(await tillDb.sales.where("synced").equals(0).count());
    }, 5000);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
      clearInterval(timer);
    };
  }, [loadLocal]);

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
    await tillDb.sales.add({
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
    });
    setCart([]);
    setBuyerPin("");
    setCheckout(null);
    const change = payments.reduce((sum, p) => sum + (p.change ?? 0), 0);
    setMessage(`Sale saved: ${kes(totals.total)}${change > 0 ? `. Change ${kes(change)}` : ""}${online ? "" : " (will sync when online)"}`);
    setPending(await tillDb.sales.where("synced").equals(0).count());
    flushSales();
    scanRef.current?.focus();
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 bg-teal-deep px-4 py-3 text-white">
        <Link href="/app" aria-label="Back office"><Wordmark size={22} light /></Link>
        <div className="flex items-center gap-4 text-sm">
          {mode === "demo" && <span className="rounded bg-amber px-2 py-0.5 font-semibold text-teal-deep">Demo mode</span>}
          <span className="flex items-center gap-1.5">
            {online ? <Wifi size={16} aria-hidden="true" /> : <WifiOff size={16} aria-hidden="true" />}
            {online ? "Online" : "Offline"} · {pending} to sync
          </span>
        </div>
      </header>

      <div className="flex flex-1 flex-wrap">
        <section className="flex min-w-0 flex-[999_1_480px] flex-col gap-4 p-4" aria-label="Products">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="scan">Scan a barcode or search</Label>
            <Input id="scan" ref={scanRef} autoFocus value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={onScan} placeholder="Scan, or type a product name" />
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
          <p className="text-xs text-muted">Cash, M-Pesa, card or Pesapal. The customer can split one sale across several.</p>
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
    </div>
  );
}
