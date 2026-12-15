"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { computeSaleTotals, TAX_TYPES, type TaxType } from "@tecler/core";
import type { PrintSettings, QueuedSale, ReceiptHead } from "@/lib/till-db";
import { kes } from "@/lib/utils";

const METHOD: Record<string, string> = { cash: "Cash", mpesa: "M-Pesa", card: "Card", credit: "On account" };

/** The same number the back office prints for a sale before KRA signs it. */
export const receiptNo = (id: string) => `S-${id.slice(0, 8).toUpperCase()}`;

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-KE", { timeZone: "Africa/Nairobi", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/**
 * A sales receipt laid out for a thermal roll. It is built from the sale saved on this device,
 * so it prints the moment the sale is done, with or without internet.
 */
export function Receipt({ sale, head, paper, reprint }: { sale: QueuedSale; head: ReceiptHead | null; paper: PrintSettings["paper"]; reprint?: boolean }) {
  const totals = computeSaleTotals(sale.lines);
  const change = sale.payments.reduce((s, p) => s + (p.change ?? 0), 0);
  const taxTypes = (Object.keys(totals.buckets) as TaxType[]).filter((t) => totals.buckets[t].taxable + totals.buckets[t].tax > 0);
  const small = paper === 58;

  return (
    <div className="receipt font-mono text-black" style={{ width: `${paper - 8}mm`, fontSize: small ? "10px" : "12px", lineHeight: 1.35 }}>
      <div className="text-center">
        <p className="font-bold" style={{ fontSize: small ? "13px" : "15px" }}>{head?.name ?? "Sales receipt"}</p>
        {head?.legalName && head.legalName !== head.name && <p>{head.legalName}</p>}
        {head?.branch && <p>{head.branch}</p>}
        {head?.address && <p>{head.address}</p>}
        {head?.phone && <p>Tel {head.phone}</p>}
        {head?.kraPin && <p>PIN: {head.kraPin}</p>}
      </div>
      <Rule />
      <p className="text-center font-bold">{head?.vatRegistered ? "SALES RECEIPT / TAX INVOICE" : "SALES RECEIPT"}{reprint ? " (COPY)" : ""}</p>
      <Row l="Receipt" r={receiptNo(sale.id)} />
      <Row l="Date" r={when(sale.soldAt)} />
      {sale.cashier && <Row l="Served by" r={sale.cashier} />}
      {sale.buyerPin && <Row l="Buyer PIN" r={sale.buyerPin} />}
      <Rule />
      {sale.lines.map((l, i) => (
        <div key={i} className="mb-1">
          <p className="break-words">{l.name}</p>
          <Row l={`  ${l.quantity} x ${l.unitPrice.toFixed(2)} ${l.taxType}`} r={totals.lines[i]!.total.toFixed(2)} />
        </div>
      ))}
      <Rule />
      <Row l="TOTAL" r={kes(totals.total)} bold />
      {sale.payments.map((p, i) => (
        <Row key={i} l={`${METHOD[p.method] ?? p.method}${p.providerRef ? ` ${p.providerRef}` : ""}`} r={(p.amount + (p.change ?? 0)).toFixed(2)} />
      ))}
      {change > 0 && <Row l="Change" r={change.toFixed(2)} bold />}
      <Rule />
      {taxTypes.map((t) => (
        <Row key={t} l={`${t} ${TAX_TYPES[t].label}`} r={`${totals.buckets[t].taxable.toFixed(2)} / ${totals.buckets[t].tax.toFixed(2)}`} />
      ))}
      <Row l="Taxable / VAT" r={`${totals.totalTaxable.toFixed(2)} / ${totals.totalTax.toFixed(2)}`} />
      <Rule />
      <p className="text-center">KRA eTIMS signature follows when the till syncs. Ask for a signed copy if you need one.</p>
      {head?.receiptFooter && <p className="mt-1 text-center font-bold">{head.receiptFooter}</p>}
      <p className="mt-1 text-center">Powered by TECLER</p>
    </div>
  );
}

function Row({ l, r, bold }: { l: string; r: string; bold?: boolean }) {
  return (
    <div className={`flex justify-between gap-2 ${bold ? "font-bold" : ""}`}>
      <span className="min-w-0 whitespace-pre-wrap">{l}</span>
      <span className="shrink-0 text-right">{r}</span>
    </div>
  );
}

function Rule() {
  return <div className="my-1 border-t border-dashed border-black" />;
}

/**
 * Puts what should come out of the printer straight under <body>. On screen it is hidden; when
 * printing, everything else is left out (so the roll isn't fed blank paper) and the page is sized to the roll.
 */
export function PrintArea({ paper, children }: { paper: PrintSettings["paper"]; children: React.ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  return createPortal(
    <div id="print-root">
      <style>{`
        @media screen { #print-root { display: none; } }
        @media print {
          @page { size: ${paper}mm auto; margin: 2mm 4mm; }
          html, body { background: white !important; min-height: 0 !important; }
          body > *:not(#print-root) { display: none !important; }
        }
      `}</style>
      {children}
    </div>,
    document.body,
  );
}
