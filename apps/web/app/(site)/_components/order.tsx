"use client";
import type { CSSProperties } from "react";
import { COVER_DAYS, LEAD_DAYS, orderWhen, PAST_DAYS, plan } from "../_lib/shop";
import { Goods } from "./goods";
import { useShop } from "./shop-provider";

/** The chart runs from ten days ago to sixteen days ahead, and from an empty shelf to TOP packets. */
const PAST = PAST_DAYS.length, AHEAD = 16, TOP = 185;
const x = (day: number) => ((day + PAST) / (PAST + AHEAD)) * 100;
const y = (packets: number) => 100 - (Math.max(0, packets) / TOP) * 100;
const path = (points: [number, number][]) => points.map(([d, n], i) => `${i ? "L" : "M"}${x(d).toFixed(2)} ${y(n).toFixed(2)}`).join("");
const at = (day: number, packets: number) => ({ left: `${x(day)}%`, top: `${y(packets)}%` }) as CSSProperties;

export function Order() {
  const { shop, dispatch } = useShop();
  const { left, min, max, inDays, quantity } = plan(shop);

  // Walk back from what is on the shelf now to where it stood ten days ago.
  const past: [number, number][] = [[0, left]];
  PAST_DAYS.toReversed().forEach((sold, i) => past.unshift([-i - 1, past[0]![1] + sold]));
  const arrives = inDays + LEAD_DAYS;
  const onArrival = Math.max(0, left - arrives * shop.pace);
  const refilled = onArrival + quantity;
  const ahead: [number, number][] = [[0, left], [arrives, onArrival], [arrives, refilled], [AHEAD, refilled - (AHEAD - arrives) * shop.pace]];

  return (
    <section className="order" id="order">
      <div className="wrap">
        <div className="scene-copy" data-line="order-words">
          <h2>Order before the shelf is empty.</h2>
          <p>Every sale comes off your stock. TECLER learns how fast each product sells, then tells you when to order and how much. Move the slider to see it change its mind.</p>
        </div>

        <div className="forecast">
          <div className="chart">
            <div
              className="plot"
              role="img"
              aria-label={`Unga 2kg: ${left} packets on the shelf today. Selling ${shop.pace} a day it reaches the reorder level of ${min} packets in ${inDays} days. An order of ${quantity} arrives ${LEAD_DAYS} days later.`}
            >
              <i className="start" data-line="chart" style={at(-PAST, past[0]![1])} />
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                <path className="minimum" d={`M0 ${y(min)}H100`} />
                <path className="today" d={`M${x(0)} 0V100`} />
                <path className="ahead" d={path(ahead)} />
                <path className="past" d={path(past)} />
              </svg>
              <i className="mark" style={at(inDays, left - inDays * shop.pace)} />
              <span className="tag tag-today" style={{ left: `${x(0)}%` }}>Today: {left} left</span>
              <span className="tag tag-min" style={{ top: `${y(min)}%` }}>Reorder level: {min}</span>
              <span className={arrives > AHEAD - 4 ? "tag tag-in tag-late" : "tag tag-in"} style={at(arrives, refilled)}>Delivery</span>
            </div>
            <div className="axis" aria-hidden="true"><span>10 days ago</span><span>In 16 days</span></div>
            <label className="pace">
              <span>If you sell <output>{shop.pace}</output> packets a day</span>
              <input
                type="range" min={4} max={16} value={shop.pace}
                style={{ "--fill": `${((shop.pace - 4) / 12) * 100}%` } as CSSProperties}
                aria-valuetext={`${shop.pace} packets a day`}
                onChange={(e) => dispatch({ type: "pace", pace: Number(e.target.value) })}
              />
            </label>
            <p className="fine">Forecasts start once a product has 28 days of sales. You can also set your own reorder level for any product.</p>
          </div>

          <div className="advice" data-line="order">
            <Goods id="unga" />
            <div>
              <span>Unga 2kg</span>
              <strong>{orderWhen(inDays)}</strong>
              <strong className="amount">{quantity} packets</strong>
            </div>
            <p>Your supplier takes {LEAD_DAYS} days and you want {COVER_DAYS} days of stock. That fills the shelf back up to {max}, with some spare for a busy day.</p>
          </div>
        </div>
      </div>
    </section>
  );
}
