"use client";
import { useState } from "react";
import { CASH, ITEMS, kes, MPESA, OIL, REORDER_LEVEL, totalOf } from "../../_lib/story";

/** The TECLER panels beside the film. `step` is how far the scroll has taken the scene. */
export interface PanelProps { step: number }

export function ShelfPanel({ step }: PanelProps) {
  const [ordered, setOrdered] = useState(false);
  return (
    <div className="card">
      <div className="card-head">
        <h3>{OIL.name}</h3>
        <span className={step > 0 ? "badge badge-in" : "badge"}>Low stock</span>
      </div>
      <p className="figure"><strong>{OIL.shelf} left</strong><span>Reorder level {REORDER_LEVEL}</span></p>
      <div className="level" aria-hidden="true">{Array.from({ length: REORDER_LEVEL }, (_, i) => <i key={i} className={i < OIL.shelf ? "on" : undefined} />)}</div>
      <div className="card-foot" aria-live="polite">
        {ordered
          ? <p>24 bottles added to a draft order for your supplier.</p>
          : <button type="button" className="btn btn-teal" onClick={() => setOrdered(true)}>Reorder</button>}
      </div>
    </div>
  );
}

const SELLERS = [["Milk 500ml", 84], ["Bread 400g", 61], ["Maize flour 2kg", 37]] as const;

export function CartPanel({ step }: PanelProps) {
  return (
    <div className="layers">
      <div className="card card-back">
        <h3>Main branch</h3>
        <h4>Best sellers today</h4>
        <ul>{SELLERS.map(([name, n]) => <li key={name}><span>{name}</span><b>{n}</b></li>)}</ul>
        <h4>Order being drafted</h4>
        <p>24 × {OIL.name}</p>
      </div>
      <div className="card">
        <div className="card-head"><h3>On the shelf</h3></div>
        <ul>
          {ITEMS.map((item, i) => (
            <li key={item.id} className={step > i ? "moved" : undefined}>
              <span>{item.name}</span>
              <b key={String(step > i)}>{step > i ? item.shelf - 1 : item.shelf}</b>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Lines({ count }: { count: number }) {
  return (
    <>
      <ul className="basket">
        {ITEMS.slice(0, count).map((i) => <li key={i.id}><span>{i.name}</span><b>{i.price}</b></li>)}
      </ul>
      <p className="sum"><span>Total</span><strong>{kes(totalOf(ITEMS.slice(0, count)))}</strong></p>
    </>
  );
}

export function BeltPanel({ step }: PanelProps) {
  return (
    <div className="card card-till">
      <div className="card-head"><h3>Till 1</h3><span className="pill">Offline, sales saved</span></div>
      <Lines count={step} />
    </div>
  );
}

export function ScanPanel({ step }: PanelProps) {
  return (
    <div className="card card-till">
      <div className="card-head"><h3>Till 1</h3><span className="pill pill-on">Online</span></div>
      <Lines count={step > 0 ? 4 : 3} />
      <ul className="split">
        <li className={step > 1 ? "in" : undefined}><span>Cash</span><b>{kes(CASH)}</b></li>
        <li className={step > 2 ? "in" : undefined}><span>M-Pesa received</span><b>{kes(MPESA)}</b></li>
      </ul>
      <p className={step > 3 ? "slip-out in" : "slip-out"}>Paid in full. Receipt printed.</p>
    </div>
  );
}

/** What each choice means in TECLER today. Charging a customer is a normal sale at the till, not a button on the breakage form. */
const CHOICES = [
  { id: "off", label: "Write off", result: "The shop carries the loss, and it shows in your reports." },
  { id: "staff", label: "Charge staff", result: "Opens a charge with room for their side of the story. You decide how it is settled." },
  { id: "customer", label: "Charge customer", result: "Ring it up at the till as a normal sale, so there is nothing to write off." },
] as const;

export function OfficePanel({ step }: PanelProps) {
  const [choice, setChoice] = useState<(typeof CHOICES)[number]["id"]>("off");
  const picked = CHOICES.find((c) => c.id === choice)!;
  return (
    <div className="card">
      <div className="card-head"><h3>Breakage</h3><span className="muted">{kes(OIL.price)}</span></div>
      <p className="broken">{OIL.name}, 1 broken</p>
      <div className={step > 0 ? "late in" : "late"}>
        <div className="choices" role="group" aria-label="Who pays for it">
          {CHOICES.map((c) => <button key={c.id} type="button" aria-pressed={c.id === choice} onClick={() => setChoice(c.id)}>{c.label}</button>)}
        </div>
        <p className="result" aria-live="polite">{picked.result}</p>
      </div>
      <p className={step > 1 ? "sum late in" : "sum late"}><span>In stock</span><strong><s>2</s> 1</strong></p>
      <p className={step > 2 ? "audit late in" : "audit late"}><b>Audit log</b> Wanjiru, supervisor, recorded 1 broken at 17:42.</p>
    </div>
  );
}
