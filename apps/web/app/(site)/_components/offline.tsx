"use client";
import type { CSSProperties } from "react";
import { dayTotals, kes, MAX_WAITING, waiting } from "../_lib/shop";
import { useShop } from "./shop-provider";

/** What the next few customers spend. */
const NEXT = [
  { amount: 230, unga: 1 }, { amount: 414, unga: 0 }, { amount: 65, unga: 0 },
  { amount: 579, unga: 1 }, { amount: 349, unga: 0 }, { amount: 460, unga: 2 },
];

export function Offline() {
  const { shop, dispatch } = useShop();
  const queue = waiting(shop);
  const day = dayTotals(shop);
  const full = queue.length >= MAX_WAITING;
  // Only the last few arrived sales stay on the drawing; the rest are in the owner's total.
  const arrived = shop.sales.filter((s) => s.synced).slice(-MAX_WAITING);
  const plural = (n: number) => (n === 1 ? "1 sale" : `${n} sales`);

  const note = !shop.online
    ? queue.length === 0
      ? "No internet. Now make a sale."
      : full
        ? "All safe on the till. Switch the internet back on."
        : `${plural(queue.length)} safe on the till, waiting for the internet.`
    : queue.length > 0
      ? "Back online. The waiting sales are going up."
      : shop.sales.length > 0
        ? "Every sale has reached you."
        : "Switch it off, then keep selling.";

  return (
    <section className={shop.online ? "offline" : "offline offline-cut"} id="offline">
      <div className="wrap">
        <div className="scene-copy" data-line="offline-words">
          <h2>Cut the internet. Keep selling.</h2>
          <p>Every till holds its own copy of your products, prices and stock, so a dropped connection never stops the queue. Try it.</p>
        </div>

        <div className="board">
          <div className="unit" data-line="shop">
            <span>Till 1, in the shop</span>
            <strong>{kes(day.till.total)}</strong>
            <span>{day.till.count} sales today</span>
            <button
              type="button"
              className="btn btn-amber"
              disabled={full}
              onClick={() => dispatch({ type: "sell", ...NEXT[shop.sales.length % NEXT.length]! })}
            >
              Make a sale
            </button>
          </div>

          <div className="track">
            <div className="wire wire-a" /><div className="wire wire-b" />
            {[...queue.map((s, i) => ({ s, at: `${i * 26}px` })), ...arrived.map((s, i) => ({ s, at: `calc(100% - ${(arrived.length - i) * 26 - 4}px)` }))]
              .sort((a, b) => a.s.id - b.s.id)
              .map(({ s, at }) => (
                <div key={s.id} className="slip" style={{ "--at": at } as CSSProperties} aria-hidden="true"><i /><i /><i /></div>
              ))}
            <button
              type="button"
              role="switch"
              aria-checked={shop.online}
              aria-label="Internet"
              className="breaker"
              onClick={() => dispatch({ type: "connect", online: !shop.online })}
            >
              <span className="lever" />
              <span className="breaker-label">Internet {shop.online ? "on" : "off"}</span>
            </button>
          </div>

          <div className="unit unit-owner" data-line="owner">
            <span>Your phone, anywhere</span>
            <strong>{kes(day.owner.total)}</strong>
            <span>{day.owner.count} sales today</span>
            <span className={shop.online ? "status" : "status status-off"}>{shop.online ? (queue.length ? "Catching up" : "Up to date") : "Shop is offline"}</span>
          </div>
        </div>
        <div className="after" data-line="note">
          <p className="note" aria-live="polite">{note}</p>
        <p className="fine">Offline you can take cash, card on your own machine, or type in an M-Pesa code. Only phone prompts and Pesapal need the internet.</p>
        </div>
      </div>
    </section>
  );
}
