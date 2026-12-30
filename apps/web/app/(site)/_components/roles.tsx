"use client";
import { useState } from "react";
import { CASHIER_OPENING, dayTotals, kes, orderWhen, plan } from "../_lib/shop";
import { useShop } from "./shop-provider";

type RoleId = "owner" | "cashier" | "clerk";

const ROLES: { id: RoleId; label: string; limits: string }[] = [
  { id: "owner", label: "Owner", limits: "Sees every branch, cost prices and profit. Adds staff and decides what each of them can do." },
  { id: "cashier", label: "Cashier", limits: "Can give up to 5% off. Can't give refunds, change prices or see what the shop paid for its stock." },
  { id: "clerk", label: "Stock clerk", limits: "Receives deliveries and records breakages. Can't sell, and can't see what the shop paid for its stock." },
];

export function Roles() {
  const { shop } = useShop();
  const [role, setRole] = useState<RoleId>("owner");
  const day = dayTotals(shop).owner;
  const mine = shop.sales.filter((s) => s.synced);
  const { left, inDays, quantity } = plan(shop);
  const unga = { name: "Unga 2kg", note: `${left} left`, value: orderWhen(inDays) };

  const screens: Record<RoleId, { title: string; stats: [string, string][]; list: string; rows: { name: string; note: string; value: string }[] }> = {
    owner: {
      title: "Your shop today",
      stats: [["Sales", kes(day.total)], ["Receipts", String(day.count)]],
      list: "Worth knowing",
      rows: [unga, { name: "Gross profit", note: "Last 30 days", value: kes(96_300) }, { name: "Dead stock", note: "No sale in 60 days", value: "3 products" }],
    },
    cashier: {
      title: "Your sales",
      stats: [["You sold today", kes(CASHIER_OPENING.total + mine.reduce((n, s) => n + s.amount, 0))], ["Receipts", String(CASHIER_OPENING.count + mine.length)]],
      list: "Your recent sales",
      rows: [
        ...mine.slice(-3).reverse().map((s) => ({ name: "Just now", note: "From this page", value: kes(s.amount) })),
        { name: "10:42", note: "M-Pesa", value: kes(644) }, { name: "10:37", note: "Cash", value: kes(195) }, { name: "10:31", note: "Cash and M-Pesa", value: kes(1_276) },
      ].slice(0, 3),
    },
    clerk: {
      title: "Stock room",
      stats: [["To reorder now", inDays <= 0 ? "1" : "0"], ["Deliveries today", "2"]],
      list: "Order soon",
      rows: [{ name: unga.name, note: unga.note, days: inDays }, { name: "Sugar 2kg", note: "44 left", days: 5 }, { name: "Milk 500ml", note: "96 left", days: 6 }]
        .sort((a, b) => a.days - b.days)
        .map(({ days, ...r }) => ({ ...r, value: days <= 0 ? `${quantity} packets now` : `In ${days} ${days === 1 ? "day" : "days"}` })),
    },
  };
  const now = screens[role];

  return (
    <section className="roles" id="staff">
      <div className="wrap roles-grid">
        <div className="scene-copy" data-line="roles-words">
          <h2>Everyone sees their own job.</h2>
          <p>Each person signs in as themselves and opens their own screen. Pick someone.</p>
          <div className="people" role="group" aria-label="Show the screen of">
            {ROLES.map((r) => (
              <button key={r.id} type="button" aria-pressed={r.id === role} onClick={() => setRole(r.id)}>{r.label}</button>
            ))}
          </div>
          <p className="limits" aria-live="polite">{ROLES.find((r) => r.id === role)!.limits}</p>
          <p className="fine">There are roles for managers, supervisors and accountants too, and you can change what any one person is allowed to do.</p>
        </div>

        <div className="desk" data-line="desk">
          <div className="desk-screen" key={role}>
            <h3>{now.title}</h3>
            <div className="stats">
              {now.stats.map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}
            </div>
            <h4>{now.list}</h4>
            <ul>
              {now.rows.map((r, i) => <li key={i}><span>{r.name}<small>{r.note}</small></span><b>{r.value}</b></li>)}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
