"use client";
import { useEffect, useState } from "react";
import { cashTender, stillDue } from "@tecler/core";
import { basketTotal, kes, PRODUCTS } from "../_lib/shop";
import { useShop } from "./shop-provider";

type Method = "mpesa" | "cash" | "card" | "mixed";
type Step = "choose" | "prompt" | "pin" | "paid";

const METHODS: { id: Method; label: string }[] = [
  { id: "mpesa", label: "M-Pesa" },
  { id: "cash", label: "Cash" },
  { id: "card", label: "Card" },
  { id: "mixed", label: "Mixed" },
];

const roundUp = (n: number, to: number) => Math.ceil(n / to) * to;

export function Pay() {
  const { shop, dispatch } = useShop();
  const [method, setMethod] = useState<Method>("mpesa");
  const [step, setStep] = useState<Step>("choose");
  const [received, setReceived] = useState(0);
  // Once paid the basket empties for the next customer, so the paid sale is kept here.
  const [paidTotal, setPaidTotal] = useState(0);

  const scanned = basketTotal(shop.basket);
  const due = scanned || PRODUCTS.unga.price;
  const total = step === "paid" ? paidTotal : due;
  // In a mix the customer hands over a round amount of cash and pays the rest by M-Pesa.
  const mixCash = Math.min(100, Math.floor(total / 2));
  const byPhone = method === "mixed" ? stillDue(total, [{ amount: mixCash }]) : total;
  const notes = [...new Set([total, roundUp(total, 50), roundUp(total, 500), roundUp(total, 1000)])].slice(0, 4);
  const change = cashTender(total, received).change;
  const usesPhone = method === "mpesa" || method === "mixed";

  function complete(amount: number) {
    setPaidTotal(amount);
    setStep("paid");
    // With nothing scanned the scene pays for one packet of unga.
    dispatch({ type: "sell", amount, unga: scanned ? (shop.basket.unga ?? 0) : 1, emptyBasket: true });
  }

  useEffect(() => {
    if (step !== "pin") return;
    const t = setTimeout(() => complete(due), 1500);
    return () => clearTimeout(t);
    // The amount can't change while the PIN is going in: scanning again cancels the prompt below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  // More goods scanned, or the internet cut, while a prompt is out: start the payment again.
  // Goods scanned after a sale is paid belong to the next customer.
  useEffect(() => {
    setStep((s) => (s === "prompt" || s === "pin" || (s === "paid" && scanned > 0) ? "choose" : s));
  }, [scanned, shop.online]);

  function pick(m: Method) {
    setMethod(m);
    setStep("choose");
    setReceived(0);
  }

  return (
    <section className="pay" id="pay">
      <div className="pay-grid wrap">
        <div className="scene-copy" data-line="pay-words">
          <h2>Paid the way your customers pay.</h2>
          <p>Send an M-Pesa prompt to the customer&apos;s phone, take cash and see the change, or split one sale across both. Try each one.</p>
          <p className="fine">The money goes straight to your own M-Pesa, card or Pesapal account. TECLER never holds it.</p>
        </div>

        <div className="panel" data-line="pay">
          <div className="total"><span>{step === "paid" ? "Paid" : "To pay"}</span><strong>{kes(total)}</strong></div>
          <div className="methods" role="group" aria-label="How the customer pays">
            {METHODS.map((m) => (
              <button key={m.id} type="button" aria-pressed={method === m.id} onClick={() => pick(m.id)}>{m.label}</button>
            ))}
          </div>

          <div className="panel-body" aria-live="polite">
            {step === "paid" ? (
              <>
                <p className="done">
                  {method === "cash" && change > 0 ? `Give back ${kes(change)} change.` : method === "mixed" ? `${kes(mixCash)} cash and ${kes(byPhone)} M-Pesa.` : "Payment received."}
                </p>
                <button type="button" className="btn btn-outline" onClick={() => pick(method)}>Next customer</button>
              </>
            ) : method === "cash" ? (
              <>
                <p>Cash received</p>
                <div className="notes">
                  {notes.map((n) => (
                    <button key={n} type="button" onClick={() => { setReceived(n); complete(total); }}>{n === total ? "Exact" : kes(n)}</button>
                  ))}
                </div>
              </>
            ) : method === "card" ? (
              <>
                <p>Charge it on your own card machine, then record it here.</p>
                <button type="button" className="btn btn-teal" onClick={() => complete(total)}>Card approved</button>
              </>
            ) : (
              <>
                <p>{method === "mixed" ? `${kes(mixCash)} in cash, ${kes(byPhone)} by M-Pesa.` : "The customer gets a prompt on their phone."}</p>
                {!shop.online
                  ? <p className="warn">Phone prompts need the internet. Offline, the cashier types in the code from the customer&apos;s M-Pesa message.</p>
                  : null}
                {!shop.online
                  ? <button type="button" className="btn btn-teal" onClick={() => complete(total)}>Enter M-Pesa code</button>
                  : step === "choose"
                    ? <button type="button" className="btn btn-teal" onClick={() => setStep("prompt")}>Send prompt</button>
                    : <button type="button" className="btn btn-outline" onClick={() => setStep("choose")}>Cancel prompt</button>}
              </>
            )}
          </div>
        </div>

        <div data-line="phone" className={usesPhone && (step === "prompt" || step === "pin") ? "phone phone-lit" : "phone"}>
          <div className="phone-screen">
            {!usesPhone ? (
              <p className="phone-idle">{method === "cash" ? "No phone needed for cash." : "No phone needed for card."}</p>
            ) : step === "prompt" || step === "pin" ? (
              <div className="prompt">
                <p>Pay <strong>{kes(byPhone)}</strong> to your shop?</p>
                <div className={step === "pin" ? "dots dots-in" : "dots"} aria-hidden="true"><i /><i /><i /><i /></div>
                <button type="button" className="btn btn-amber" disabled={step === "pin"} onClick={() => setStep("pin")}>
                  {step === "pin" ? "Paying" : "Pay as customer"}
                </button>
              </div>
            ) : step === "paid" ? (
              <p className="phone-paid">{kes(byPhone)} paid</p>
            ) : (
              <p className="phone-idle">The customer&apos;s phone</p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
