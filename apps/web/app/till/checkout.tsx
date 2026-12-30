"use client";
import { useEffect, useRef, useState } from "react";
import { addPayment, cashTender, round2, stillDue } from "@tecler/core";
import { Banknote, CheckCircle2, CreditCard, Globe, Layers, Loader2, Smartphone, X, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import type { PaymentOptions, TenderPayment } from "@/lib/till-db";
import { cn, kes } from "@/lib/utils";

type Method = "cash" | "mpesa" | "card" | "pesapal";
/** One method for the whole sale, or a mix that adds up to it. */
type Mode = Method | "mixed";

interface Pending {
  id: string;
  provider: "mpesa_daraja" | "pesapal";
  amount: number;
  status: "pending" | "succeeded" | "failed" | "cancelled";
  message: string | null;
  receipt: string | null;
  method: string;
  redirectUrl: string | null;
}

/** Taps closer together than this are one tap. */
const DOUBLE_TAP_MS = 400;
const MPESA_CODE = /^[A-Z0-9]{10}$/i;
const METHOD_LABEL: Record<string, string> = { cash: "Cash", mpesa: "M-Pesa", card: "Card", credit: "Credit" };

/**
 * Take payment for one sale. M-Pesa (a prompt on the customer's phone, or a code typed in), card on
 * the shop's terminal and the Pesapal page each take the full total; cash takes the total or more and
 * gives change. "Mixed" adds payments of any method until they cover the total.
 */
export function Checkout({
  total, online, live, branchId, options, onComplete, onClose,
}: {
  total: number;
  online: boolean;
  live: boolean;
  branchId: string;
  options: PaymentOptions;
  onComplete: (payments: TenderPayment[]) => void;
  onClose: () => void;
}) {
  const [tenders, setTenders] = useState<TenderPayment[]>([]);
  const paid = round2(tenders.reduce((s, t) => s + t.amount, 0));
  const remaining = stillDue(total, tenders);
  const change = round2(tenders.reduce((s, t) => s + (t.change ?? 0), 0));
  const [mode, setMode] = useState<Mode>("cash");
  /** The method of the next payment in a mixed sale. */
  const [part, setPart] = useState<Method>("cash");
  const mixed = mode === "mixed";
  const method: Method = mode === "mixed" ? part : mode;
  const [amount, setAmount] = useState(String(total));
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);
  const promptsOk = online && live;
  const canPrompt = promptsOk && options.mpesaPrompt;
  const firstField = useRef<HTMLInputElement>(null);
  const completed = useRef(false);
  /** When the last part of a mixed payment was added. */
  const addedAt = useRef(-Infinity);
  /** M-Pesa, card and Pesapal payments already on a mixed sale: that money has left the customer. */
  const held = tenders.filter((t) => t.method !== "cash");
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    // The first part of a mixed payment is for the cashier to type; the next one defaults to the rest.
    setAmount(remaining && !(mixed && remaining === total) ? String(remaining) : "");
  }, [remaining, total, mixed]);

  // Changing the method keeps the amount already typed.
  useEffect(() => {
    setCode("");
    setError("");
    firstField.current?.focus();
  }, [remaining, mixed, method]);

  // Reloading or closing the till would forget those payments too.
  const holdsMoney = held.length > 0;
  useEffect(() => {
    if (!holdsMoney) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [holdsMoney]);

  /** After a part is added, offer a method the sale doesn't have yet. */
  function suggestNext(used: string[]) {
    const next = (["cash", "mpesa", "card"] as const).find((m) => !used.includes(m));
    if (next) setPart(next);
  }

  /** Take in what the server says about a request, adding it to the sale once it is paid. */
  function applyUpdate(request: Pending, p: Pending) {
    setPending((cur) => (cur && cur.id === p.id ? { ...cur, ...p, provider: cur.provider } : cur));
    if (p.status === "succeeded") {
      const paidBy = request.provider === "mpesa_daraja" || p.method === "mpesa" ? "mpesa" : "card";
      setTenders((ts) => ts.some((t) => t.requestId === p.id) ? ts
        : [...ts, { method: paidBy, amount: request.amount, providerRef: p.receipt ?? undefined, requestId: p.id }]);
      suggestNext([...tenders.map((t) => t.method), paidBy]);
    }
  }

  // Poll a prompt or payment page until it ends.
  useEffect(() => {
    if (!pending || pending.status !== "pending") return;
    const t = setInterval(async () => {
      const res = await fetch(`/api/payments/${pending.id}`, { cache: "no-store" }).catch(() => null);
      if (!res?.ok) return;
      applyUpdate(pending, (await res.json()) as Pending);
    }, 3000);
    return () => clearInterval(t);
  }, [pending]);

  const value = () => {
    const n = round2(Number(amount));
    if (!Number.isFinite(n) || n <= 0) {
      setError("Enter an amount.");
      return null;
    }
    return n;
  };

  async function startPrompt(provider: "mpesa_daraja" | "pesapal") {
    const n = mixed ? value() : total;
    if (n == null) return;
    if (n > remaining + 0.005) return setError(`That's more than the ${kes(remaining)} still due.`);
    // Safaricom only takes whole shillings. A last part with cents is rounded up by the prompt itself.
    if (provider === "mpesa_daraja" && n < remaining && !Number.isInteger(n)) return setError("M-Pesa prompts are in whole shillings. Take the cents in cash.");
    if (provider === "mpesa_daraja" && !/^(?:\+?254|0)?[17]\d{8}$/.test(phone.replace(/\s/g, ""))) return setError("Enter the customer's Safaricom number, like 0712 345 678.");
    setError("");
    const id = crypto.randomUUID();
    setPending({ id, provider, amount: n, status: "pending", message: provider === "mpesa_daraja" ? "Sending the prompt..." : "Opening Pesapal...", receipt: null, method: "", redirectUrl: null });
    const res = await fetch("/api/payments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requestId: id, branchId, provider, amount: n, phone: phone || null }),
    }).catch(() => null);
    if (!res) return setPending((p) => p && { ...p, status: "failed", message: "No internet connection." });
    const body = await res.json();
    if (!res.ok) return setPending((p) => p && { ...p, status: "failed", message: body.error ?? "Could not start the payment." });
    setPending((p) => p && { ...p, ...body, provider });
  }

  async function cancelPrompt() {
    if (!pending) return;
    const res = await fetch(`/api/payments/${pending.id}`, { method: "DELETE" }).catch(() => null);
    if (res?.status === 409) {
      // It ended before the cancel arrived. The customer may have just paid, so ask before dropping it.
      const now = await fetch(`/api/payments/${pending.id}`, { cache: "no-store" }).catch(() => null);
      if (now?.ok) return applyUpdate(pending, (await now.json()) as Pending);
    }
    setPending(null);
  }

  const methods: { id: Method; label: string; icon: typeof Banknote }[] = [
    { id: "cash", label: "Cash", icon: Banknote },
    { id: "mpesa", label: "M-Pesa", icon: Smartphone },
    { id: "card", label: "Card", icon: CreditCard },
    ...(options.pesapal ? [{ id: "pesapal" as const, label: "Pesapal", icon: Globe }] : []),
  ];
  const modes: { id: Mode; label: string; icon: typeof Banknote }[] = [...methods, { id: "mixed", label: "Mixed", icon: Layers }];
  const busy = pending?.status === "pending";
  const quickCash = [...new Set([remaining, ...[50, 100, 200, 500, 1000].map((s) => Math.ceil(remaining / s) * s)])].filter((v) => v >= remaining && v > 0).slice(0, 4);

  // Paying the whole sale one way: what completing it now would record, or null while it can't be completed.
  const received = Number(amount);
  const cash = cashTender(total, amount.trim() && Number.isFinite(received) ? round2(received) : 0);
  function wholePayment(): TenderPayment | null {
    const ref = code.trim().toUpperCase();
    if (method === "cash") return cash.short > 0 || !amount.trim() ? null : { method: "cash", amount: cash.amount, change: cash.change };
    if (method === "mpesa") return MPESA_CODE.test(ref) ? { method: "mpesa", amount: total, providerRef: ref } : null;
    if (method === "card") return { method: "card", amount: total, providerRef: ref || undefined };
    return null; // Pesapal only counts once Pesapal confirms it.
  }
  const settled = tenders.length > 0 && remaining === 0;
  const whole = mixed || tenders.length > 0 ? null : wholePayment();
  const changeDue = settled ? change : (whole?.change ?? 0);
  const ready = !busy && (settled || whole !== null);

  // Mixed: the payment being entered counts in the totals shown, so the cashier sees where it will land before adding it.
  const typed = amount.trim() && Number.isFinite(received) ? Math.max(0, round2(received)) : 0;
  const entering = !mixed || settled ? 0 : busy ? pending!.amount : typed;
  const enteringCash = cashTender(remaining, entering);
  const enteringAmount = method === "cash" ? enteringCash.amount : entering;
  const mixTotal = round2(paid + enteringAmount);
  const mixChange = settled ? change : round2(change + (method === "cash" ? enteringCash.change : 0));
  const mixLeft = round2(total - mixTotal);

  const methodLabel = methods.find((m) => m.id === method)!.label;
  const ref = code.trim().toUpperCase();
  const waitingOnPrompt = pending !== null && pending.status !== "succeeded";
  /** Why the part being entered can't be added yet, for the button; null when it can. */
  function partProblem(): string | null {
    if (busy) return "Waiting for payment";
    if (waitingOnPrompt || entering <= 0) return `${kes(remaining)} still due`;
    if (mixLeft < 0) return `${kes(-mixLeft)} too much`;
    if (method === "pesapal") return "Waiting for Pesapal payment";
    if (method === "mpesa" && !MPESA_CODE.test(ref)) return canPrompt ? "Send the prompt first" : "Type the M-Pesa code";
    if (method === "mpesa" && tenders.some((t) => t.providerRef === ref)) return "This M-Pesa code is already added";
    return null;
  }
  const problem = mixed && !settled ? partProblem() : null;
  const addingPart = mixed && !settled && problem === null;
  const canFinish = ready || addingPart;

  function save(payments: TenderPayment[]) {
    if (completed.current) return;
    completed.current = true; // A double tap must not save the sale twice.
    onComplete(payments);
  }

  /** The one main button: adds the part being entered, and completes the sale once nothing is left to pay. */
  function finish() {
    // The next part is offered with the rest of the total filled in, so the second half of a double tap could take it too.
    if (performance.now() - addedAt.current < DOUBLE_TAP_MS) return;
    if (ready) return save(settled ? tenders : [whole!]);
    if (!addingPart) return;
    const next = addPayment(tenders, method === "cash"
      ? { method: "cash", amount: enteringCash.amount, change: enteringCash.change }
      : { method: method === "mpesa" ? "mpesa" : "card", amount: entering, providerRef: ref || undefined });
    if (stillDue(total, next) === 0) return save(next);
    addedAt.current = performance.now();
    setTenders(next);
    suggestNext(next.map((t) => t.method));
  }

  const giveChange = (n: number) => (n > 0 ? ` · give ${kes(n)} change` : "");
  const finishLabel = ready ? `Complete sale${giveChange(changeDue)}`
    : addingPart ? (mixLeft === 0 ? `Complete sale${giveChange(mixChange)}` : `Add ${methodLabel} ${kes(enteringAmount)}`)
    : problem ?? (method === "cash" ? `Cash is ${kes(cash.short)} short` : method === "mpesa" ? "Waiting for M-Pesa payment" : "Waiting for payment");

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="checkout-title" className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-0 sm:items-center sm:p-4">
      <div className="flex max-h-dvh w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-t-2xl bg-white p-5 sm:rounded-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="checkout-title" className="font-display text-xl font-bold">Take payment</h2>
            <p className="text-sm text-muted">{mixed ? `Add payments until they cover ${kes(total)}.` : method === "cash" ? "Cash must be the total or more." : "The full total is charged."}</p>
          </div>
          <Button variant="ghost" size="sm" aria-label="Back to the sale" onClick={() => (holdsMoney ? setLeaving(true) : onClose())} disabled={busy}><X size={18} /></Button>
        </div>

        {leaving && (
          <div role="alertdialog" aria-labelledby="leaving-title" aria-describedby="leaving-text" className="flex flex-col gap-3 rounded-xl border border-red-700 p-4">
            <div>
              <p id="leaving-title" className="font-semibold text-red-700">The customer has already paid {kes(round2(held.reduce((sum, t) => sum + t.amount, 0)))}</p>
              <p id="leaving-text" className="text-sm">
                {held.map((t) => `${METHOD_LABEL[t.method]}${t.providerRef ? ` ${t.providerRef}` : ""}`).join(", ")}. If you close now, this payment won&apos;t be on any sale and you will have to refund it or sort it out by hand.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button autoFocus onClick={() => setLeaving(false)}>Stay and finish the sale</Button>
              <Button variant="outline" className="text-red-700" onClick={onClose}>Close anyway</Button>
            </div>
          </div>
        )}

        {!mixed && <div className="grid grid-cols-3 gap-2 rounded-xl bg-mist p-3 text-center">
          <div><p className="text-xs text-muted">Total</p><p className="font-display text-lg font-bold tabular-nums">{kes(total)}</p></div>
          {settled
            ? <div><p className="text-xs text-muted">Paid</p><p className="font-semibold tabular-nums">{kes(paid)}</p></div>
            : <div><p className="text-xs text-muted">{method === "cash" ? "Cash received" : "To charge"}</p><p className="font-semibold tabular-nums">{kes(method === "cash" ? cash.amount + cash.change : total)}</p></div>}
          <div><p className="text-xs text-muted">Change</p><p className={cn("font-semibold tabular-nums", changeDue > 0 && "text-teal")}>{kes(changeDue)}</p></div>
        </div>}

        {(mixed || tenders.length > 0) && (
          <div className="shrink-0 overflow-hidden rounded-xl border border-line text-sm">
            <ul aria-label="Payments so far" className="divide-y divide-line">
              {tenders.map((t, i) => (
                <li key={i} className="flex items-center justify-between px-3 py-2">
                  <span>
                    <span className="font-medium">{METHOD_LABEL[t.method]}</span>
                    {t.providerRef && <span className="text-muted"> · {t.providerRef}</span>}
                    {t.change ? <span className="text-muted"> · change {kes(t.change)}</span> : null}
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="font-semibold tabular-nums">{kes(t.amount)}</span>
                    {t.requestId ? (
                      <CheckCircle2 size={16} className="text-teal" aria-label="Confirmed" />
                    ) : (
                      <button type="button" className="text-muted hover:text-red-700" aria-label={`Remove ${METHOD_LABEL[t.method]} ${kes(t.amount)}`} onClick={() => setTenders((ts) => ts.filter((_, j) => j !== i))}><X size={16} /></button>
                    )}
                  </span>
                </li>
              ))}
              {mixed && !settled && (
                <li className="flex items-center justify-between py-2 pl-3 pr-9 text-teal">
                  <span><span className="font-medium">{methodLabel}</span> · {busy ? "waiting" : "adding now"}</span>
                  <span className="font-semibold tabular-nums">{kes(enteringAmount)}</span>
                </li>
              )}
            </ul>
            {mixed && (
              <dl className="grid grid-cols-[1fr_auto] gap-y-1 border-t border-line bg-mist py-2 pl-3 pr-9">
                <dt className="font-semibold">Total of payments</dt><dd className="text-right font-semibold tabular-nums">{kes(mixTotal)}</dd>
                <dt className="font-display text-base font-bold">Sale total</dt><dd className="text-right font-display text-base font-bold tabular-nums">{kes(total)}</dd>
                <dt className={cn(mixLeft < 0 ? "text-red-700" : "text-muted")}>{mixLeft < 0 ? "Too much by" : mixLeft === 0 && mixChange > 0 ? "Change" : "Left to pay"}</dt>
                <dd className={cn("text-right tabular-nums", mixLeft < 0 ? "font-semibold text-red-700" : "text-muted")}>{kes(mixLeft === 0 && mixChange > 0 ? mixChange : Math.abs(mixLeft))}</dd>
              </dl>
            )}
          </div>
        )}

        {!settled && (
          <>
            {/* Once a mixed sale has a payment it stays mixed, so the choice makes way for the next part. */}
            {tenders.length === 0 && <div role="tablist" aria-label="How the customer pays" className="grid auto-cols-fr grid-flow-col gap-2">
              {modes.map((m) => (
                <button key={m.id} type="button" role="tab" aria-selected={mode === m.id} disabled={busy} onClick={() => { setMode(m.id); setPending(null); }}
                  className={cn("flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl border text-sm font-semibold disabled:opacity-50", mode === m.id ? "border-teal bg-teal text-white" : "border-line hover:border-teal")}>
                  <m.icon size={18} aria-hidden="true" />{m.label}
                </button>
              ))}
            </div>}

            {mixed && (
              <div role="radiogroup" aria-label="Method for this payment" className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium">Add</span>
                {methods.map((m) => (
                  <button key={m.id} type="button" role="radio" aria-checked={part === m.id} disabled={busy} onClick={() => { setPart(m.id); setPending(null); }}
                    className={cn("min-h-10 rounded-full border px-4 text-sm font-semibold disabled:opacity-50", part === m.id ? "border-teal bg-mist text-teal" : "border-line hover:border-teal")}>
                    {m.label}
                  </button>
                ))}
              </div>
            )}

            {pending && (pending.status !== "succeeded") ? (
              <div className="flex flex-col gap-3 rounded-xl border border-line p-4" role="status" aria-live="polite">
                <div className="flex items-center gap-2">
                  {pending.status === "pending" ? <Loader2 size={18} className="animate-spin text-teal" aria-hidden="true" /> : <XCircle size={18} className="text-red-700" aria-hidden="true" />}
                  <p className="text-sm font-medium">
                    {pending.provider === "mpesa_daraja" ? "M-Pesa prompt" : "Pesapal payment"} for {kes(pending.amount)}: {pending.status === "pending" ? "waiting" : pending.status}
                  </p>
                </div>
                {pending.message && <p className="text-sm text-muted">{pending.message}</p>}
                {pending.provider === "pesapal" && pending.status === "pending" && pending.redirectUrl && (
                  <>
                    <iframe src={pending.redirectUrl} title="Pesapal payment page" className="h-[460px] w-full rounded-lg border border-line" />
                    <a href={pending.redirectUrl} target="_blank" rel="noreferrer" className="text-sm text-teal underline">Open the payment page in a new window</a>
                  </>
                )}
                <div className="flex gap-2">
                  {pending.status === "pending"
                    ? <Button variant="outline" onClick={cancelPrompt}>Cancel</Button>
                    : <Button variant="outline" onClick={() => setPending(null)}>Try again</Button>}
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {(mixed || method === "cash") && (
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="tender-amount">{method === "cash" ? "Cash received" : "Amount"}</Label>
                    <Input id="tender-amount" ref={firstField} type="number" inputMode="decimal" min={0} step="any" value={amount} onFocus={(e) => e.target.select()} onChange={(e) => { setAmount(e.target.value); setError(""); }} />
                  </div>
                )}

                {method === "cash" && (
                  <>
                    {(!mixed || tenders.length > 0) && (
                      <div className="flex flex-wrap gap-2">
                        {quickCash.map((v) => <Button key={v} variant="outline" size="sm" onClick={() => setAmount(String(v))}>{v === remaining ? "Exact" : kes(v)}</Button>)}
                      </div>
                    )}
                  </>
                )}

                {method === "mpesa" && (
                  <>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="tender-phone">Customer&apos;s M-Pesa number</Label>
                      <Input id="tender-phone" type="tel" inputMode="tel" autoComplete="off" placeholder="0712 345 678" disabled={!canPrompt} aria-describedby={canPrompt ? undefined : "prompt-off"} className="disabled:bg-mist" value={phone} onChange={(e) => { setPhone(e.target.value); setError(""); }} />
                    </div>
                    <Button size="lg" variant="accent" disabled={!canPrompt} onClick={() => startPrompt("mpesa_daraja")}><Smartphone size={18} aria-hidden="true" />Send prompt{mixed && entering <= 0 ? "" : ` for ${kes(mixed ? entering : total)}`}</Button>
                    {canPrompt ? (
                      <details className="text-sm">
                        <summary className="cursor-pointer text-muted">Customer already paid to the till? Type the code</summary>
                        <ManualCode code={code} setCode={setCode} />
                      </details>
                    ) : (
                      <div>
                        <p id="prompt-off" className="text-sm text-muted">
                          {!live ? "Sign in to send prompts." : !online ? "Prompts need the internet." : "To send prompts, the owner connects M-Pesa in Settings > Integrations."} For now, ask the customer to pay to your till and type the code from their SMS.
                        </p>
                        <ManualCode code={code} setCode={setCode} />
                      </div>
                    )}
                  </>
                )}

                {method === "card" && (
                  <>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="tender-code">Approval code from the card machine (optional)</Label>
                      <Input id="tender-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="123456" />
                    </div>
                    {options.pesapal && <p className="text-xs text-muted">No card machine? Use Pesapal to take the card online.</p>}
                  </>
                )}

                {method === "pesapal" && (
                  <>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="tender-phone">Customer's phone</Label>
                      <Input id="tender-phone" type="tel" inputMode="tel" placeholder="0712 345 678" value={phone} onChange={(e) => { setPhone(e.target.value); setError(""); }} />
                    </div>
                    <Button size="lg" variant="accent" disabled={!promptsOk} onClick={() => startPrompt("pesapal")}><Globe size={18} aria-hidden="true" />Open Pesapal payment page</Button>
                    <p className="text-xs text-muted">The customer pays by card, M-Pesa or Airtel Money on the Pesapal page.{!promptsOk && " Needs the internet."}</p>
                  </>
                )}
                {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
              </div>
            )}
          </>
        )}

        <Button size="lg" disabled={!canFinish} onClick={finish} className="min-h-14 text-base">{finishLabel}</Button>
      </div>
    </div>
  );
}

function ManualCode({ code, setCode }: { code: string; setCode: (v: string) => void }) {
  return <Input className="mt-2" aria-label="M-Pesa code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="TLK1AB2CD3" maxLength={10} />;
}
