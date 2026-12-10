import { useEffect, useState } from "react";
import { computeSaleTotals, newId, type SaleLine } from "@tecler/core";
import { db } from "./db";
import { flushOutbox } from "./sync";
import { Wordmark } from "./Wordmark";

const DEVICE_ID = localStorage.getItem("tecler.device") ?? (() => {
  const id = newId();
  localStorage.setItem("tecler.device", id);
  return id;
})();

const DEMO_ITEM: SaleLine = { itemCode: "KE-DEMO-1", classCode: "50161800", name: "Sugar 2kg", unitPrice: 349, quantity: 1, taxType: "B" };

export function App() {
  const [online, setOnline] = useState(navigator.onLine);
  const [cart, setCart] = useState<SaleLine[]>([]);
  const [pending, setPending] = useState(0);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    const timer = setInterval(async () => {
      await flushOutbox(DEVICE_ID).catch(() => 0);
      setPending(await db.sales.where("synced").equals(0).count());
    }, 5000);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
      clearInterval(timer);
    };
  }, []);

  const totals = computeSaleTotals(cart);

  async function completeSale() {
    if (cart.length === 0) return;
    await db.sales.add({ id: newId(), createdAt: new Date().toISOString(), lines: cart, total: totals.total, synced: 0 });
    setCart([]);
    setPending(await db.sales.where("synced").equals(0).count());
  }

  return (
    <main style={{ fontFamily: "Inter, system-ui, sans-serif", maxWidth: 480, margin: "0 auto", padding: 24 }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <Wordmark />
        <span style={{ fontSize: 13, color: online ? "#0E5A6B" : "#9A5B00" }}>
          {online ? "Online" : "Offline"} · {pending} to sync
        </span>
      </header>
      <button type="button" onClick={() => setCart([...cart, DEMO_ITEM])} style={{ marginTop: 24, minHeight: 44 }}>
        Add demo item
      </button>
      <ul>
        {cart.map((l, i) => (
          <li key={i}>{l.name}: KES {l.unitPrice.toFixed(2)}</li>
        ))}
      </ul>
      <p>VAT: KES {totals.totalTax.toFixed(2)}</p>
      <p style={{ fontSize: 24, fontWeight: 700 }}>Total: KES {totals.total.toFixed(2)}</p>
      <button type="button" onClick={completeSale} style={{ minHeight: 44 }}>
        Complete sale
      </button>
    </main>
  );
}
