import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb, withTenant } from "@tecler/db";
import { DELIVERY_STATUS, deliverableLines, getDelivery, type DeliveryStatus } from "@tecler/module-pos/deliveries";
import { ActionForm, Field } from "@/components/form-kit";
import { Card } from "@/components/ui/card";
import { fmtDate, fmtDateTime } from "@/lib/options";
import { can, requirePermission } from "@/lib/session";
import { addPhotoAction, closeDeliveryAction, failDeliveryAction, sendDeliveryAction } from "../actions";
import { PhotoField, SignatureField } from "./proof-fields";

export const dynamic = "force-dynamic";

export default async function Delivery({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const shop = await requirePermission("pos.reports");
  const found = await withTenant(getDb(), shop.orgId, async (tx) => {
    const d = await getDelivery(tx, id, shop.branches.map((b) => b.id));
    return d && { ...d, left: await deliverableLines(tx, d.note.saleId) };
  });
  if (!found) notFound();
  const { note: d, sale, lines, proofs, left } = found;
  const canDeliver = can(shop, "pos.deliver");
  const open = d.status === "preparing" || d.status === "on_the_way";
  const received = d.status === "delivered" || d.status === "differences";
  const more = left.some((l) => l.left > 0);
  // What the customer turned down on this trip, filled in for them on the sale's return form.
  const refused = received ? lines.filter((l) => Number(l.accepted) < Number(l.quantity)).map((l) => `${l.lineNo}:${Number(l.quantity) - Number(l.accepted)}`).join(",") : "";
  const facts: [string, string][] = [
    ["Deliver to", d.deliverTo], ["Address", d.address], ["Phone", d.phone ?? "—"], ["Deliver on", fmtDate(d.deliverOn)],
    ["Driver", d.driver ?? "—"], ["Vehicle", d.vehicle ?? "—"],
    ...(d.sentAt ? [["Left the shop", fmtDateTime(d.sentAt)] as [string, string]] : []),
    ...(d.closedAt ? [["Closed", fmtDateTime(d.closedAt)] as [string, string]] : []),
    ...(d.receivedBy ? [["Received by", d.receivedBy] as [string, string]] : []),
    ...(d.note ? [["Note for the driver", d.note] as [string, string]] : []),
    ...(d.outcomeNote ? [[received ? "What was different" : "Why not delivered", d.outcomeNote] as [string, string]] : []),
  ];
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <Link href="/app/deliveries" className="text-sm text-teal underline">Back to deliveries</Link>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold">{d.number}</h1>
          <p className="text-sm font-medium">{DELIVERY_STATUS[d.status as DeliveryStatus] ?? d.status}</p>
        </div>
        <div className="flex gap-3 text-sm">
          <a className="text-teal underline" target="_blank" href={`/print/delivery-note/${d.id}`}>Print delivery note</a>
          <Link className="text-teal underline" href={`/app/sales/${sale.id}`}>See the sale</Link>
        </div>
      </header>

      <Card className="grid gap-3 text-sm sm:grid-cols-3">
        {facts.map(([k, v]) => <div key={k}><p className="text-muted">{k}</p><p className="break-words font-medium">{v}</p></div>)}
      </Card>

      <Card className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line text-muted"><tr><th className="p-3">Item</th><th className="p-3 text-right">Sent</th>{received && <th className="p-3 text-right">Kept by customer</th>}</tr></thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.lineNo} className="border-b border-line last:border-0">
                <td className="p-3 font-medium">{l.name}</td>
                <td className="p-3 text-right">{Number(l.quantity)} {l.unit}</td>
                {received && <td className={Number(l.accepted) < Number(l.quantity) ? "p-3 text-right font-semibold text-red-700" : "p-3 text-right"}>{Number(l.accepted)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {canDeliver && d.status === "preparing" && (
        <Card>
          <h2 className="mb-4 font-display text-lg font-bold">Send it out</h2>
          <ActionForm action={sendDeliveryAction} submit="Goods have left" className="lg:grid-cols-3">
            <input type="hidden" name="noteId" value={d.id} />
            <Field label="Driver or rider" name="driver" required maxLength={120} defaultValue={d.driver ?? ""} />
            <Field label="Vehicle number (optional)" name="vehicle" maxLength={40} defaultValue={d.vehicle ?? ""} />
          </ActionForm>
        </Card>
      )}

      {canDeliver && d.status === "on_the_way" && (
        <Card>
          <h2 className="font-display text-lg font-bold">Record what the customer received</h2>
          <p className="mb-4 text-sm text-muted">Get a signature on this screen or a photo of the signed paper. You can add the photo later, but nothing else can change once this is saved.</p>
          <ActionForm action={closeDeliveryAction} submit="Save and close" className="items-start lg:grid-cols-2">
            <input type="hidden" name="noteId" value={d.id} />
            {lines.map((l) => (
              <Field key={l.lineNo} label={`${l.name}: kept, of ${Number(l.quantity)} sent`} name={`qty_${l.lineNo}`} type="number" min={0} max={Number(l.quantity)} step="any" required defaultValue={Number(l.quantity)} />
            ))}
            <Field label="Received by (name)" name="receivedBy" required maxLength={160} />
            <Field label="If anything was refused, broken or missing, say why" name="outcomeNote" maxLength={500} />
            <SignatureField />
            <PhotoField />
          </ActionForm>
        </Card>
      )}

      {canDeliver && open && (
        <Card>
          <h2 className="mb-4 font-display text-lg font-bold">Not delivered</h2>
          <ActionForm action={failDeliveryAction} submit="Mark as not delivered" className="lg:grid-cols-[1fr_14rem]">
            <input type="hidden" name="noteId" value={d.id} />
            <Field label="Why? The goods go back on the “still to send” list." name="reason" required minLength={3} maxLength={500} placeholder="For example: nobody was at the gate" />
          </ActionForm>
        </Card>
      )}

      {!open && more && !d.restClosed && (
        <Card className="flex flex-col gap-2 text-sm">
          <h2 className="font-display text-lg font-bold">Goods the customer is still waiting for</h2>
          <p>{left.filter((l) => l.left > 0).map((l) => `${l.left} × ${l.name}`).join(", ")}</p>
          <p className="text-muted">
            If the customer doesn&apos;t want them, {Number(sale.onAccount) > 0 ? "credit them on the invoice. That takes them off what the customer owes" : "refund them from the sale. That makes the credit note"} and puts them back in stock. Then write off anything broken.
          </p>
          <div className="flex gap-4">
            {canDeliver && <Link className="text-teal underline" href={`/app/deliveries/new?sale=${sale.id}`}>Deliver the rest</Link>}
            {can(shop, "pos.refund") && <Link className="text-teal underline" href={`/app/sales/${sale.id}?back=${refused}#return`}>{Number(sale.onAccount) > 0 ? "Credit what was refused" : "Refund what was refused"}</Link>}
          </div>
        </Card>
      )}

      {received && (
        <Card className="flex flex-col gap-4">
          <h2 className="font-display text-lg font-bold">Proof of delivery</h2>
          {proofs.length === 0 && <p className="text-sm text-muted">No signature or photo yet.</p>}
          <div className="flex flex-wrap items-start gap-4">
            {proofs.map((p) => (
              // eslint-disable-next-line @next/next/no-img-element
              <figure key={p.kind}><img src={p.image} alt={p.kind === "photo" ? "Photo of the signed delivery note" : "Customer's signature"} className="max-h-72 rounded border border-line" /><figcaption className="mt-1 text-xs text-muted">{p.kind === "photo" ? "Signed paper" : "Signature"}</figcaption></figure>
            ))}
          </div>
          {canDeliver && !proofs.some((p) => p.kind === "photo") && (
            <ActionForm action={addPhotoAction} submit="Save photo" className="lg:grid-cols-2">
              <input type="hidden" name="noteId" value={d.id} />
              <PhotoField />
            </ActionForm>
          )}
        </Card>
      )}
    </div>
  );
}
