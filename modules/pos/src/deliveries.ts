/**
 * Delivery notes: goods from a sale sent to the customer, and what the customer accepted.
 * The sale took the goods out of stock, so nothing here moves stock. Goods that come back
 * are put back by refunding the sale.
 */
import { allocateDocNo, and, asc, branches, customers, deliveryNoteLines, deliveryNotes, deliveryProofs, desc, eq, inArray, ne, products, saleLines, sales, sql, type TenantTx } from "@tecler/db";
import type { SQL } from "drizzle-orm";
import { z } from "zod";
import { refundableLines } from "./till";

export class DeliveryError extends Error {}

export const DELIVERY_STATUS = {
  preparing: "Preparing",
  on_the_way: "On the way",
  delivered: "Delivered",
  differences: "Delivered with differences",
  not_delivered: "Not delivered",
} as const;
export type DeliveryStatus = keyof typeof DELIVERY_STATUS;
export const isOpen = (status: string) => status === "preparing" || status === "on_the_way";

const n = (v: unknown) => Number(v ?? 0);
const round3 = (v: number) => Math.round(v * 1000) / 1000;
const optional = (max: number, label: string) => z.string().trim().max(max, `Keep the ${label} under ${max} characters.`).optional().nullable().transform((v) => v || null);
const lineQty = z.array(z.object({ lineNo: z.number().int().positive(), quantity: z.number("Quantities must be numbers.").nonnegative("Quantities can't be below zero.") }));

export const deliveryInput = z.object({
  saleId: z.string().uuid(),
  deliverTo: z.string().trim().min(2, "Enter who the goods are going to.").max(160, "Keep the name under 160 characters."),
  address: z.string().trim().min(3, "Enter where the goods are going.").max(300, "Keep the address under 300 characters."),
  phone: optional(30, "phone number"),
  deliverOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the delivery date."),
  driver: optional(120, "driver's name"),
  vehicle: optional(40, "vehicle number"),
  note: optional(500, "note"),
  lines: lineQty,
});
export type DeliveryInput = z.input<typeof deliveryInput>;

/** About 500 KB of picture. The screens shrink photos below this, so a whole form stays under the 1 MB a server takes by default. */
const MAX_IMAGE = 700_000;
const image = z
  .string()
  .max(MAX_IMAGE, "That picture is too big. Take it again.")
  .regex(/^data:image\/(?:png;base64,iVBORw0KGgo|jpeg;base64,\/9j\/)[A-Za-z0-9+/]*={0,2}$/, "That picture can't be read. Use a JPEG or PNG.");
const picture = z.string().optional().nullable().transform((v) => v || null).pipe(image.nullable());

export const closeDeliveryInput = z.object({
  noteId: z.string().uuid(),
  receivedBy: z.string().trim().min(2, "Enter who received the goods.").max(160, "Keep the name under 160 characters."),
  /** What the customer kept, for every line on the note. */
  lines: lineQty,
  outcomeNote: optional(500, "note"),
  signature: picture,
  photo: picture,
});

/** What can still go out for each line of a sale: sold, less refunded, less on other notes. */
export async function deliverableLines(tx: TenantTx, saleId: string, exceptNoteId?: string) {
  const lines = await refundableLines(tx, saleId);
  const sent = await tx
    .select({ lineNo: deliveryNoteLines.lineNo, quantity: sql<string>`sum(coalesce(${deliveryNoteLines.accepted}, ${deliveryNoteLines.quantity}))` })
    .from(deliveryNoteLines)
    .innerJoin(deliveryNotes, eq(deliveryNotes.id, deliveryNoteLines.noteId))
    .where(and(eq(deliveryNotes.saleId, saleId), ne(deliveryNotes.status, "not_delivered"), exceptNoteId ? ne(deliveryNotes.id, exceptNoteId) : undefined))
    .groupBy(deliveryNoteLines.lineNo);
  const out = new Map(sent.map((s) => [s.lineNo, n(s.quantity)]));
  return lines.map((l) => ({ lineNo: l.lineNo, name: l.name, productId: l.productId, sold: l.sold, left: Math.max(0, round3(l.left - (out.get(l.lineNo) ?? 0))) }));
}

/** A sale ready to deliver, with the customer's details to start from. */
export async function saleToDeliver(tx: TenantTx, saleId: string, branchIds: string[]) {
  if (!z.string().uuid().safeParse(saleId).success || branchIds.length === 0) return null;
  const [s] = await tx
    .select({ id: sales.id, branchId: sales.branchId, cashierId: sales.cashierId, soldAt: sales.soldAt, total: sales.total, buyerName: sales.buyerName, buyerPin: sales.buyerPin, customerId: sales.customerId })
    .from(sales)
    .where(and(eq(sales.id, saleId), eq(sales.status, "completed"), inArray(sales.branchId, branchIds)))
    .limit(1);
  if (!s) return null;
  const match = s.customerId ? eq(customers.id, s.customerId) : s.buyerPin ? and(eq(customers.kraPin, s.buyerPin), eq(customers.active, true)) : undefined;
  const [c] = match ? await tx.select({ name: customers.name, phone: customers.phone, address: customers.address }).from(customers).where(match).limit(1) : [];
  // A second trip usually goes to the same place as the first.
  const [last] = await tx
    .select({ name: deliveryNotes.deliverTo, phone: deliveryNotes.phone, address: deliveryNotes.address })
    .from(deliveryNotes).where(eq(deliveryNotes.saleId, saleId)).orderBy(desc(deliveryNotes.createdAt)).limit(1);
  return {
    ...s,
    to: last ?? { name: c?.name ?? s.buyerName, phone: c?.phone ? `0${c.phone.slice(3)}` : null, address: c?.address ?? null },
    lines: await deliverableLines(tx, saleId),
  };
}

export async function createDelivery(tx: TenantTx, orgId: string, raw: DeliveryInput, by: { userId?: string; branchIds: string[] }) {
  const d = deliveryInput.parse(raw);
  // Locked, so two people can't send the same goods twice.
  const [sale] = await tx.select({ id: sales.id, branchId: sales.branchId, status: sales.status }).from(sales).where(eq(sales.id, d.saleId)).limit(1).for("update");
  if (!sale || !by.branchIds.includes(sale.branchId)) throw new DeliveryError("That sale doesn't exist.");
  if (sale.status !== "completed") throw new DeliveryError("Only a completed sale can be delivered.");
  const chosen = d.lines.filter((l) => l.quantity > 0);
  if (chosen.length === 0) throw new DeliveryError("Enter how many of at least one item are going out.");
  if (new Set(chosen.map((l) => l.lineNo)).size !== chosen.length) throw new DeliveryError("An item is listed twice.");
  const can = new Map((await deliverableLines(tx, sale.id)).map((l) => [l.lineNo, l]));
  const unitOf = new Map(
    (await tx.select({ lineNo: saleLines.lineNo, unit: products.unit }).from(saleLines).innerJoin(products, eq(products.id, saleLines.productId)).where(eq(saleLines.saleId, sale.id))).map((r) => [r.lineNo, r.unit]),
  );
  for (const l of chosen) {
    const room = can.get(l.lineNo);
    if (!room) throw new DeliveryError("One of the items isn't on this sale.");
    if (l.quantity > room.left + 1e-9) throw new DeliveryError(room.left > 0 ? `Only ${room.left} of ${room.name} can still go out.` : `All of ${room.name} has already gone out or been refunded.`);
  }
  const number = await allocateDocNo(tx, orgId, "delivery_note");
  const [note] = await tx
    .insert(deliveryNotes)
    .values({ orgId, branchId: sale.branchId, saleId: sale.id, number, deliverTo: d.deliverTo, address: d.address, phone: d.phone, deliverOn: d.deliverOn, driver: d.driver, vehicle: d.vehicle, note: d.note, createdBy: by.userId ?? null })
    .returning();
  await tx.insert(deliveryNoteLines).values(chosen.map((l) => ({ orgId, noteId: note!.id, lineNo: l.lineNo, name: can.get(l.lineNo)!.name, unit: unitOf.get(l.lineNo) ?? null, quantity: String(round3(l.quantity)) })));
  return note!;
}

/** The note, locked until the transaction ends. */
async function lockOpen(tx: TenantTx, noteId: string, branchIds: string[]) {
  const [note] = z.string().uuid().safeParse(noteId).success ? await tx.select().from(deliveryNotes).where(eq(deliveryNotes.id, noteId)).limit(1).for("update") : [];
  if (!note || !branchIds.includes(note.branchId)) throw new DeliveryError("That delivery note doesn't exist.");
  if (!isOpen(note.status)) throw new DeliveryError(`${note.number} is already closed as “${DELIVERY_STATUS[note.status as DeliveryStatus]}”. A closed note can't be changed.`);
  return note;
}

const noteLines = (tx: TenantTx, noteId: string) => tx.select().from(deliveryNoteLines).where(eq(deliveryNoteLines.noteId, noteId)).orderBy(asc(deliveryNoteLines.lineNo));

/** The goods leave the shop. */
export async function sendDelivery(tx: TenantTx, noteId: string, raw: { driver?: string | null; vehicle?: string | null }, by: { branchIds: string[] }) {
  const d = deliveryInput.pick({ driver: true, vehicle: true }).parse(raw);
  const note = await lockOpen(tx, noteId, by.branchIds);
  if (note.status !== "preparing") throw new DeliveryError(`${note.number} is already on the way.`);
  const driver = d.driver ?? note.driver;
  if (!driver) throw new DeliveryError("Enter who is taking the goods.");
  // Something may have been refunded since the note was made.
  const can = new Map((await deliverableLines(tx, note.saleId, note.id)).map((l) => [l.lineNo, l.left]));
  for (const l of await noteLines(tx, note.id)) {
    if (n(l.quantity) > (can.get(l.lineNo) ?? 0) + 1e-9) throw new DeliveryError(`Some of ${l.name} was refunded after this note was made. Mark the note as not delivered and make a new one.`);
  }
  const [row] = await tx.update(deliveryNotes).set({ status: "on_the_way", driver, vehicle: d.vehicle ?? note.vehicle, sentAt: new Date() }).where(eq(deliveryNotes.id, note.id)).returning();
  return row!;
}

/** The customer took all or some of the goods. */
export async function closeDelivery(tx: TenantTx, orgId: string, raw: z.input<typeof closeDeliveryInput>, by: { userId?: string; branchIds: string[] }) {
  const d = closeDeliveryInput.parse(raw);
  const note = await lockOpen(tx, d.noteId, by.branchIds);
  if (note.status !== "on_the_way") throw new DeliveryError("Send the goods out first, then record what was received.");
  const kept = new Map(d.lines.map((l) => [l.lineNo, round3(l.quantity)]));
  let different = false;
  let any = false;
  for (const l of await noteLines(tx, note.id)) {
    const accepted = kept.get(l.lineNo);
    if (accepted === undefined) throw new DeliveryError(`Enter how many of ${l.name} the customer kept.`);
    if (accepted > n(l.quantity)) throw new DeliveryError(`Only ${n(l.quantity)} of ${l.name} went out.`);
    if (accepted < n(l.quantity)) different = true;
    if (accepted > 0) any = true;
    await tx.update(deliveryNoteLines).set({ accepted: String(accepted) }).where(eq(deliveryNoteLines.id, l.id));
  }
  if (!any) throw new DeliveryError("The customer kept nothing. Use “Not delivered” instead.");
  if (different && !d.outcomeNote) throw new DeliveryError("Say why the customer didn't keep everything.");
  const [row] = await tx
    .update(deliveryNotes)
    .set({ status: different ? "differences" : "delivered", receivedBy: d.receivedBy, outcomeNote: d.outcomeNote, closedAt: new Date(), closedBy: by.userId ?? null })
    .where(eq(deliveryNotes.id, note.id))
    .returning();
  const proofs = ([["signature", d.signature], ["photo", d.photo]] as const).flatMap(([kind, img]) => (img ? [{ orgId, noteId: note.id, kind, image: img, createdBy: by.userId ?? null }] : []));
  if (proofs.length) await tx.insert(deliveryProofs).values(proofs);
  return row!;
}

/** Nobody was there, or the trip was called off. The goods count as still to send. */
export async function failDelivery(tx: TenantTx, noteId: string, reason: string, by: { userId?: string; branchIds: string[] }) {
  const why = z.string().trim().min(3, "Say why it wasn't delivered.").max(500, "Keep the reason under 500 characters.").parse(reason);
  const note = await lockOpen(tx, noteId, by.branchIds);
  const [row] = await tx.update(deliveryNotes).set({ status: "not_delivered", outcomeNote: why, closedAt: new Date(), closedBy: by.userId ?? null }).where(eq(deliveryNotes.id, note.id)).returning();
  return row!;
}

/** Add the photo of the signed paper after the driver is back. Proof already there is never replaced. */
export async function addDeliveryPhoto(tx: TenantTx, orgId: string, noteId: string, raw: string, by: { userId?: string; branchIds: string[] }) {
  const img = image.parse(raw);
  const [note] = z.string().uuid().safeParse(noteId).success ? await tx.select().from(deliveryNotes).where(eq(deliveryNotes.id, noteId)).limit(1) : [];
  if (!note || !by.branchIds.includes(note.branchId)) throw new DeliveryError("That delivery note doesn't exist.");
  if (note.status !== "delivered" && note.status !== "differences") throw new DeliveryError("Record what the customer received first.");
  const added = await tx.insert(deliveryProofs).values({ orgId, noteId: note.id, kind: "photo", image: img, createdBy: by.userId ?? null }).onConflictDoNothing().returning({ id: deliveryProofs.id });
  if (!added.length) throw new DeliveryError("This note already has a photo.");
  return note;
}

/** The customer isn't getting the rest of this sale delivered: stop showing it as still to send. */
export async function closeRest(tx: TenantTx, saleId: string, by: { branchIds: string[] }) {
  if (!z.string().uuid().safeParse(saleId).success || by.branchIds.length === 0) throw new DeliveryError("That sale doesn't exist.");
  const r = await tx.update(deliveryNotes).set({ restClosed: true }).where(and(eq(deliveryNotes.saleId, saleId), inArray(deliveryNotes.branchId, by.branchIds))).returning({ id: deliveryNotes.id });
  if (!r.length) throw new DeliveryError("That sale has no delivery notes.");
}

const noteColumns = {
  id: deliveryNotes.id, number: deliveryNotes.number, status: deliveryNotes.status, saleId: deliveryNotes.saleId, deliverTo: deliveryNotes.deliverTo, address: deliveryNotes.address,
  phone: deliveryNotes.phone, deliverOn: deliveryNotes.deliverOn, driver: deliveryNotes.driver, vehicle: deliveryNotes.vehicle, closedAt: deliveryNotes.closedAt, branch: branches.name,
  hasProof: sql<boolean>`exists (select 1 from ${deliveryProofs} where ${deliveryProofs.noteId} = ${deliveryNotes.id})`,
};

export async function listDeliveries(tx: TenantTx, opts: { branchIds: string[]; open?: boolean; saleId?: string; limit?: number }) {
  if (opts.branchIds.length === 0) return [];
  const open = inArray(deliveryNotes.status, ["preparing", "on_the_way"]);
  return tx
    .select(noteColumns)
    .from(deliveryNotes)
    .innerJoin(branches, eq(branches.id, deliveryNotes.branchId))
    .where(and(inArray(deliveryNotes.branchId, opts.branchIds), opts.saleId ? eq(deliveryNotes.saleId, opts.saleId) : undefined, opts.open === undefined ? undefined : opts.open ? open : sql`not (${open})`))
    .orderBy(opts.open ? asc(deliveryNotes.deliverOn) : desc(deliveryNotes.createdAt))
    .limit(opts.limit ?? 200);
}

/** Sales partly delivered, or whose delivery failed, with goods the customer is still waiting for. */
export async function stillToSend(tx: TenantTx, branchIds: string[]) {
  if (branchIds.length === 0) return [];
  const q: SQL = sql`
    select distinct on (d.sale_id) d.sale_id, d.deliver_to, d.address, d.number
    from pos.delivery_notes d
    where d.branch_id in (${sql.join(branchIds.map((b) => sql`${b}::uuid`), sql`, `)})
      and not exists (select 1 from pos.delivery_notes x where x.sale_id = d.sale_id and x.rest_closed)
      and (select sum(l.quantity) from pos.sale_lines l where l.sale_id = d.sale_id)
        - coalesce((select sum(coalesce(l.accepted, l.quantity)) from pos.delivery_notes x join pos.delivery_note_lines l on l.note_id = x.id where x.sale_id = d.sale_id and x.status <> 'not_delivered'), 0) > 0
    order by d.sale_id, d.created_at desc
    limit 200`;
  const r = (await tx.execute(q)) as unknown;
  const found = (Array.isArray(r) ? r : (r as { rows: unknown[] }).rows) as Record<string, string>[];
  // The query only finds candidates. Refunds are matched line by line here, so one item's refund can't hide another that is still waiting.
  const out: { saleId: string; deliverTo: string; address: string; lastNumber: string; lines: { name: string; left: number }[] }[] = [];
  for (const f of found) {
    const lines = (await deliverableLines(tx, f.sale_id!)).filter((l) => l.left > 0).map((l) => ({ name: l.name, left: l.left }));
    if (lines.length) out.push({ saleId: f.sale_id!, deliverTo: f.deliver_to!, address: f.address!, lastNumber: f.number!, lines });
  }
  return out;
}

export async function getDelivery(tx: TenantTx, id: string, branchIds?: string[]) {
  if (!z.string().uuid().safeParse(id).success) return null;
  const [note] = await tx.select().from(deliveryNotes).where(eq(deliveryNotes.id, id)).limit(1);
  if (!note || (branchIds && !branchIds.includes(note.branchId))) return null;
  const [sale] = await tx.select({ id: sales.id, onAccount: sales.onAccount, cashierId: sales.cashierId, etimsInvoiceNo: sales.etimsInvoiceNo }).from(sales).where(eq(sales.id, note.saleId)).limit(1);
  const lines = await tx
    .select({ lineNo: deliveryNoteLines.lineNo, name: deliveryNoteLines.name, unit: deliveryNoteLines.unit, quantity: deliveryNoteLines.quantity, accepted: deliveryNoteLines.accepted, unitPrice: saleLines.unitPrice, sold: saleLines.quantity, total: saleLines.total })
    .from(deliveryNoteLines)
    .innerJoin(saleLines, and(eq(saleLines.saleId, note.saleId), eq(saleLines.lineNo, deliveryNoteLines.lineNo)))
    .where(eq(deliveryNoteLines.noteId, id))
    .orderBy(asc(deliveryNoteLines.lineNo));
  const proofs = await tx.select({ kind: deliveryProofs.kind, image: deliveryProofs.image }).from(deliveryProofs).where(eq(deliveryProofs.noteId, id)).orderBy(desc(deliveryProofs.kind));
  return { note, sale: sale!, lines, proofs };
}
