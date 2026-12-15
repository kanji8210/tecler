import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getDb, withTenant } from "@tecler/db";
import { DOC_KINDS, DOC_PERMISSION, loadDocument, type DocKind } from "@/lib/documents";
import { can, requireShop } from "@/lib/session";
import { PrintButton } from "./print-button";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Document" };

const UUID = /^[0-9a-f-]{36}$/i;

export default async function PrintDocument({ params, searchParams }: { params: Promise<{ kind: string; id: string }>; searchParams: Promise<{ as?: string; from?: string; to?: string }> }) {
  const { kind, id } = await params;
  const { as, from, to } = await searchParams;
  const iso = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
  if (!DOC_KINDS.includes(kind as DocKind) || !UUID.test(id)) notFound();
  const shop = await requireShop();
  if (!can(shop, DOC_PERMISSION[kind as DocKind])) redirect("/app?denied=1");
  const found = await withTenant(getDb(), shop.orgId, (tx) => loadDocument(tx, shop.orgId, kind as DocKind, id, as, { from: iso(from), to: iso(to) }));
  if (!found) notFound();
  const { doc, head } = found;
  const narrow = doc.format === "receipt";

  return (
    <div className={narrow ? "mx-auto w-[80mm] bg-white p-3 text-[12px] print:w-full print:p-0" : "mx-auto max-w-[210mm] bg-white p-10 text-sm print:max-w-none print:p-0"}>
      <style>{`@page { size: ${narrow ? "80mm auto" : "A4"}; margin: ${narrow ? "4mm" : "14mm"}; } @media print { html, body { background: white; } }`}</style>
      <div className="mb-4 flex justify-end gap-2 print:hidden">
        {kind === "sale" && (
          <nav className="mr-auto flex gap-3 text-sm">
            <a className="text-teal underline" href="?as=receipt">Receipt</a>
            <a className="text-teal underline" href="?as=invoice">Invoice</a>
            <a className="text-teal underline" href="?as=delivery">Delivery note</a>
          </nav>
        )}
        <PrintButton />
      </div>

      <header className={narrow ? "text-center" : "flex items-start justify-between gap-6 border-b-2 border-ink pb-4"}>
        <div>
          <p className={narrow ? "text-base font-bold" : "font-display text-2xl font-bold"}>{head.name}</p>
          {head.legalName && head.legalName !== head.name && <p>{head.legalName}</p>}
          {head.branch && <p>{head.branch}</p>}
          {head.address && <p>{head.address}</p>}
          <p>{[head.phone, head.email].filter(Boolean).join(" · ")}</p>
          {head.kraPin && <p className="font-semibold">KRA PIN: {head.kraPin}</p>}
        </div>
        <div className={narrow ? "mt-2 border-y border-dashed border-ink py-1" : "text-right"}>
          <p className={narrow ? "font-bold uppercase" : "font-display text-xl font-bold uppercase"}>{doc.title}</p>
          <p className="font-semibold">{doc.number}</p>
          <p>{doc.date}</p>
        </div>
      </header>

      <section className={narrow ? "mt-2" : "mt-6 grid grid-cols-2 gap-6"}>
        {doc.party && (
          <div>
            <p className="text-xs uppercase text-muted">{doc.party.label}</p>
            <p className="font-semibold">{doc.party.name}</p>
            {doc.party.lines.map((l) => <p key={l}>{l}</p>)}
          </div>
        )}
        <dl className={narrow ? "" : "grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 self-start"}>
          {doc.meta.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted">{k}</dt>
              <dd className={narrow ? "mb-1" : ""}>{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      <table className={narrow ? "mt-2 w-full" : "mt-6 w-full border-collapse"}>
        <thead>
          <tr className="border-b border-ink">
            {doc.columns.map((c) => <th key={c.key} className={`py-1.5 ${narrow ? "" : "px-2"} font-semibold ${c.align === "right" ? "text-right" : "text-left"}`}>{c.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {doc.rows.map((r, i) => (
            <tr key={i} className="border-b border-line">
              {doc.columns.map((c) => <td key={c.key} className={`py-1.5 ${narrow ? "" : "px-2"} align-top ${c.align === "right" ? "text-right" : ""}`}>{r[c.key]}</td>)}
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-3 flex justify-end">
        <dl className="grid min-w-[50%] grid-cols-[1fr_auto] gap-x-6 gap-y-1">
          {doc.totals.map(([k, v], i) => (
            <div key={k} className={`contents ${i === doc.totals.length - 1 ? "font-bold" : ""}`}>
              <dt>{k}</dt><dd className="text-right">{v}</dd>
            </div>
          ))}
        </dl>
      </div>

      {doc.notes && <p className="mt-6 whitespace-pre-line text-xs">{doc.notes}</p>}

      {doc.signatures.length > 0 && (
        <div className="mt-12 grid grid-cols-2 gap-10">
          {doc.signatures.map((s) => (
            <div key={s}><div className="h-10 border-b border-ink" /><p className="mt-1 text-xs">{s} · Name, signature, date</p></div>
          ))}
        </div>
      )}

      <footer className={`mt-8 text-center text-xs text-muted ${narrow ? "" : "border-t border-line pt-3"}`}>
        {doc.footer && <p className="mb-1 text-ink">{doc.footer}</p>}
        <p>Generated by TECLER · {head.name}</p>
      </footer>
    </div>
  );
}
