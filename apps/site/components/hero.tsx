"use client";
import { useState } from "react";
import { links } from "@/lib/links";
import { basketTotal, kes, PRODUCTS, type ProductId } from "@/lib/shop";
import { Goods } from "./goods";
import { useShop } from "./shop-provider";

const SHELF: ProductId[] = ["milk", "unga", "sugar"];

export function Hero() {
  const { shop, dispatch } = useShop();
  // The count restarts the flash when the same pack is scanned twice.
  const [flash, setFlash] = useState<{ id: ProductId; n: number } | null>(null);
  const total = basketTotal(shop.basket);
  const lines = SHELF.filter((id) => shop.basket[id]);

  return (
    <section className="hero">
      <div className="hero-grid wrap">
        <div className="hero-copy">
          <h1><span>Every sale. </span><span>Every product. </span><span>Every branch.</span></h1>
          <div className="rule" data-line="rule" />
          <p>The till for Kenyan shops. It keeps selling when the internet drops, and tells you what to reorder before you run out.</p>
          <div className="actions">
            <a className="btn btn-amber" href={links.signUp}>Create your shop</a>
            <a className="btn btn-line" href={links.till}>Try the till</a>
          </div>
        </div>

        <div className="stage">
          <div className="goods">
            <div className="beam" data-line="beam" />
            {SHELF.map((id) => (
              <button
                key={id}
                type="button"
                className={`pack pack-${id}`}
                aria-label={`Scan ${PRODUCTS[id].name}, ${kes(PRODUCTS[id].price)}`}
                onClick={() => {
                  dispatch({ type: "scan", id });
                  setFlash((f) => ({ id, n: (f?.n ?? 0) + 1 }));
                }}
              >
                <Goods id={id} />
                {flash?.id === id && <span key={flash.n} className="flash" />}
              </button>
            ))}
          </div>

          <div className="tablet" data-line="till">
            <div className="screen">
              <div className="screen-top">
                <strong>Till 1</strong>
                <span className={shop.online ? "status" : "status status-off"}>{shop.online ? "Online" : "Offline"}</span>
              </div>
              <div className="lines" aria-live="polite">
                {lines.length === 0 && <p className="hint">Tap a product to scan it.</p>}
                {lines.map((id) => (
                  <div key={`${id}-${shop.basket[id]}`} className="line">
                    <span>{PRODUCTS[id].name}{shop.basket[id]! > 1 && <small> × {shop.basket[id]}</small>}</span>
                    <span>{kes(PRODUCTS[id].price * shop.basket[id]!)}</span>
                  </div>
                ))}
              </div>
              <div className="total"><span>Total</span><strong>{kes(total)}</strong></div>
              {total > 0
                ? <a className="btn btn-teal" href="#pay">Take payment</a>
                : <span className="btn btn-teal btn-idle">Take payment</span>}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
