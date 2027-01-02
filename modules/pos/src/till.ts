/**
 * Till work that needs the server: shifts with cash-up (the Z-report) and refunds.
 */
import { computeSaleTotals, round2 } from "@tecler/core";
import { allocateDocNo, and, customerPaymentAllocations, customerPayments, customers, desc, eq, saleLines, sales, shifts, sql, user, type TenantTx } from "@tecler/db";
import type { SQL } from "drizzle-orm";
import { z } from "zod";
import { recordSale } from "./server";

export class TillError extends Error {}

const n = (v: unknown) => Number(v ?? 0);

type Row = Record<string, unknown>;
async function rows<T extends Row = Row>(tx: TenantTx, q: SQL): Promise<T[]> {
  const r = (await tx.execute(q)) as unknown;
  return (Array.isArray(r) ? r : (r as { rows: T[] }).rows) as T[];
}

/* ---------- Shifts ---------- */

export const openShiftInput = z.object({
  branchId: z.string().uuid(),
  openingFloat: z.coerce.number().nonnegative("The float can't be negative").max(10_000_000),
  deviceId: z.string().max(80).optional().nullable(),
});

export const closeShiftInput = z.object({
  shiftId: z.string().uuid(),
  countedCash: z.coerce.number({ message: "Enter the cash you counted" }).nonnegative("The cash counted can't be negative"),
  note: z.string().max(500).optional().nullable(),
});

export interface ShiftTotals {
  salesCount: number;
  refundsCount: number;
  salesTotal: number;
  refundsTotal: number;
  /** Takings less refunds, by method. */
  byMethod: Record<string, number>;
}

export interface ShiftView {
  id: string;
  number: string;
  branchId: string;
  cashierId: string;
  cashierName: string | null;
  status: "open" | "closed";
  openedAt: Date;
  closedAt: Date | null;
  openingFloat: number;
  totals: ShiftTotals;
  expectedCash: number;
  countedCash: number | null;
  cashVariance: number | null;
  note: string | null;
  closedByName: string | null;
}

/** Sales and refunds a cashier took in a branch between two times, by payment method. */
export async function shiftTotals(tx: TenantTx, f: { cashierId: string; branchId: string; from: Date; to: Date }): Promise<ShiftTotals> {
  const [r = {}] = await rows(tx, sql`
    select
      count(*) filter (where s.status = 'completed')::int as sales_count,
      count(*) filter (where s.status = 'credit_note')::int as refunds_count,
      coalesce(sum(s.total) filter (where s.status = 'completed'), 0) as sales_total,
      coalesce(sum(s.total) filter (where s.status = 'credit_note'), 0) as refunds_total
    from pos.sales s
    where s.cashier_id = ${f.cashierId} and s.branch_id = ${f.branchId}
      and s.sold_at >= ${f.from.toISOString()} and s.sold_at <= ${f.to.toISOString()}
      and s.status in ('completed', 'credit_note')`);
  const list = await rows(tx, sql`
    select p.method, coalesce(sum(p.amount * (case when s.status = 'credit_note' then -1 else 1 end)), 0) as amount
    from pos.sales s join pos.payments p on p.sale_id = s.id
    where s.cashier_id = ${f.cashierId} and s.branch_id = ${f.branchId}
      and s.sold_at >= ${f.from.toISOString()} and s.sold_at <= ${f.to.toISOString()}
      and s.status in ('completed', 'credit_note')
    group by p.method`);
  const byMethod: Record<string, number> = { cash: 0, mpesa: 0, card: 0, credit: 0 };
  for (const m of list) byMethod[String(m.method)] = round2(n(m.amount));
  return {
    salesCount: n(r.sales_count),
    refundsCount: n(r.refunds_count),
    salesTotal: round2(n(r.sales_total)),
    refundsTotal: round2(n(r.refunds_total)),
    byMethod,
  };
}

type ShiftRow = typeof shifts.$inferSelect;

async function view(tx: TenantTx, s: ShiftRow, now = new Date()): Promise<ShiftView> {
  const names = await rows<{ id: string; name: string }>(tx, sql`select id, name from "user" where id in (${s.cashierId}, ${s.closedBy ?? s.cashierId})`);
  const nameOf = new Map(names.map((u) => [u.id, u.name]));
  const open = s.status === "open";
  const totals: ShiftTotals = open
    ? await shiftTotals(tx, { cashierId: s.cashierId, branchId: s.branchId, from: s.openedAt, to: now })
    : {
        salesCount: s.salesCount ?? 0,
        refundsCount: s.refundsCount ?? 0,
        salesTotal: n(s.salesTotal),
        refundsTotal: n(s.refundsTotal),
        byMethod: s.byMethod ?? {},
      };
  const expectedCash = open ? round2(n(s.openingFloat) + (totals.byMethod.cash ?? 0)) : n(s.expectedCash);
  return {
    id: s.id,
    number: s.number,
    branchId: s.branchId,
    cashierId: s.cashierId,
    cashierName: nameOf.get(s.cashierId) ?? null,
    status: open ? "open" : "closed",
    openedAt: s.openedAt,
    closedAt: s.closedAt,
    openingFloat: n(s.openingFloat),
    totals,
    expectedCash,
    countedCash: s.countedCash == null ? null : n(s.countedCash),
    cashVariance: s.cashVariance == null ? null : n(s.cashVariance),
    note: s.note,
    closedByName: s.closedBy ? (nameOf.get(s.closedBy) ?? null) : null,
  };
}

/** The cashier's open shift in a branch, if any, with its takings so far. */
export async function currentShift(tx: TenantTx, cashierId: string, branchId: string): Promise<ShiftView | null> {
  const [s] = await tx.select().from(shifts)
    .where(and(eq(shifts.cashierId, cashierId), eq(shifts.branchId, branchId), eq(shifts.status, "open")))
    .limit(1);
  return s ? view(tx, s) : null;
}

/** Start a shift with the cash in the drawer. If one is already open, that one is returned. */
export async function openShift(tx: TenantTx, orgId: string, cashierId: string, raw: z.input<typeof openShiftInput>): Promise<ShiftView> {
  const input = openShiftInput.parse(raw);
  const existing = await currentShift(tx, cashierId, input.branchId);
  if (existing) return existing;
  const number = await allocateDocNo(tx, orgId, "shift");
  const [row] = await tx.insert(shifts).values({
    orgId,
    branchId: input.branchId,
    cashierId,
    deviceId: input.deviceId ?? null,
    number,
    openingFloat: input.openingFloat.toFixed(2),
  }).returning();
  return view(tx, row!);
}

/**
 * Close a shift with the cash counted. Takings are worked out from the sales recorded so far,
 * so the till should push its queued sales first. Returns the Z-report.
 */
export async function closeShift(tx: TenantTx, closedBy: string, raw: z.input<typeof closeShiftInput>, opts: { anyCashier?: boolean; now?: Date } = {}): Promise<ShiftView> {
  const input = closeShiftInput.parse(raw);
  const [s] = await tx.select().from(shifts).where(eq(shifts.id, input.shiftId)).for("update").limit(1);
  if (!s) throw new TillError("That shift doesn't exist.");
  if (s.status !== "open") throw new TillError(`Shift ${s.number} is already closed.`);
  if (s.cashierId !== closedBy && !opts.anyCashier) throw new TillError("You can only close your own shift.");
  const now = opts.now ?? new Date();
  const totals = await shiftTotals(tx, { cashierId: s.cashierId, branchId: s.branchId, from: s.openedAt, to: now });
  const expected = round2(n(s.openingFloat) + (totals.byMethod.cash ?? 0));
  const variance = round2(input.countedCash - expected);
  const [row] = await tx.update(shifts).set({
    status: "closed",
    closedAt: now,
    closedBy,
    salesCount: totals.salesCount,
    refundsCount: totals.refundsCount,
    salesTotal: totals.salesTotal.toFixed(2),
    refundsTotal: totals.refundsTotal.toFixed(2),
    byMethod: totals.byMethod,
    expectedCash: expected.toFixed(2),
    countedCash: input.countedCash.toFixed(2),
    cashVariance: variance.toFixed(2),
    note: input.note?.trim() || null,
  }).where(eq(shifts.id, s.id)).returning();
  return view(tx, row!);
}

export async function getShift(tx: TenantTx, id: string): Promise<ShiftView | null> {
  const [s] = await tx.select().from(shifts).where(eq(shifts.id, id)).limit(1);
  return s ? view(tx, s) : null;
}

/** Recent shifts, newest first, optionally for some branches only. */
export async function listShifts(tx: TenantTx, opts: { branchIds?: string[]; limit?: number } = {}): Promise<ShiftView[]> {
  const rows = await tx.select().from(shifts).orderBy(desc(shifts.openedAt)).limit(opts.limit ?? 100);
  const allowed = opts.branchIds ? new Set(opts.branchIds) : null;
  const out: ShiftView[] = [];
  for (const r of rows) if (!allowed || allowed.has(r.branchId)) out.push(await view(tx, r));
  return out;
}

/* ---------- Refunds ---------- */

export const REFUND_METHODS = ["cash", "mpesa", "card"] as const;

export const refundInput = z.object({
  saleId: z.string().uuid(),
  lines: z.array(z.object({ lineNo: z.number().int().positive(), quantity: z.number().nonnegative() })).min(1),
  /** Left out for an invoice on a customer's account: that always comes off what they owe. */
  method: z.enum(REFUND_METHODS).optional(),
  /** M-Pesa code or card reversal reference for the money sent back. */
  reference: z.string().trim().max(80).optional().nullable(),
  reason: z.string().trim().min(3, "Say why the customer is returning the goods").max(300),
});
export type RefundInput = z.input<typeof refundInput>;

export interface RefundableLine {
  lineNo: number;
  productId: string | null;
  name: string;
  unitPrice: number;
  sold: number;
  refunded: number;
  left: number;
}

const lineKey = (productId: string | null, name: string, unitPrice: number) => `${productId ?? name}|${unitPrice.toFixed(2)}`;

/** Each line of a sale with how much has already been refunded and how much still can be. */
export async function refundableLines(tx: TenantTx, saleId: string): Promise<RefundableLine[]> {
  const lines = await tx.select().from(saleLines).where(eq(saleLines.saleId, saleId)).orderBy(saleLines.lineNo);
  const done = await rows(tx, sql`
    select l.product_id, l.name, l.unit_price, sum(l.quantity) as qty
    from pos.sales s join pos.sale_lines l on l.sale_id = s.id
    where s.original_sale_id = ${saleId} and s.status = 'credit_note'
    group by l.product_id, l.name, l.unit_price`);
  const refunded = new Map<string, number>();
  for (const d of done) {
    refunded.set(lineKey((d.product_id as string | null) ?? null, String(d.name), n(d.unit_price)), n(d.qty));
  }
  return lines.map((l) => {
    const key = lineKey(l.productId, l.name, n(l.unitPrice));
    const sold = n(l.quantity);
    // Two lines of the same product share what was refunded, first line first.
    const already = Math.min(sold, refunded.get(key) ?? 0);
    refunded.set(key, (refunded.get(key) ?? 0) - already);
    return { lineNo: l.lineNo, productId: l.productId, name: l.name, unitPrice: n(l.unitPrice), sold, refunded: already, left: round2(sold - already) };
  });
}

/**
 * Refund some or all of a sale: records a credit note against it (stock goes back on the shelf)
 * with the money paid back by one method. Checks what is left to refund and the person's refund limit.
 */
export async function createRefund(
  tx: TenantTx,
  orgId: string,
  raw: RefundInput,
  by: { userId: string; refundMax: number; deviceId?: string; now?: Date },
): Promise<{ id: string; total: number; account: AccountCredit | null }> {
  const input = refundInput.parse(raw);
  // Locked, so two people can't refund the same goods at once.
  const [sale] = await tx.select().from(sales).where(eq(sales.id, input.saleId)).limit(1).for("update");
  if (!sale) throw new TillError("That sale doesn't exist.");
  if (sale.status !== "completed") throw new TillError("Only a completed sale can be refunded.");
  const onAccount = n(sale.onAccount) > 0;

  const all = await tx.select().from(saleLines).where(eq(saleLines.saleId, sale.id)).orderBy(saleLines.lineNo);
  const left = new Map((await refundableLines(tx, sale.id)).map((l) => [l.lineNo, l]));
  const chosen = input.lines.filter((l) => l.quantity > 0);
  if (chosen.length === 0) throw new TillError("Enter how many of each item are coming back.");

  const lines = chosen.map((c) => {
    const orig = all.find((l) => l.lineNo === c.lineNo);
    const room = left.get(c.lineNo);
    if (!orig || !room) throw new TillError("That line isn't on this sale.");
    if (c.quantity > room.left + 1e-9) throw new TillError(`Only ${room.left} of ${orig.name} can still be refunded.`);
    const share = c.quantity / n(orig.quantity);
    return {
      productId: orig.productId,
      itemCode: orig.itemCode ?? "",
      classCode: orig.classCode ?? "",
      name: orig.name,
      unitPrice: n(orig.unitPrice),
      quantity: c.quantity,
      discount: round2(n(orig.discount) * share),
      taxType: orig.taxType as "A" | "B" | "C" | "D" | "E",
    };
  });
  const total = computeSaleTotals(lines).total;
  if (total > by.refundMax) throw new TillError(`This refund of KES ${total.toLocaleString("en-KE")} is over your limit of KES ${by.refundMax.toLocaleString("en-KE")}. Ask a manager.`);
  if (!onAccount && !input.method) throw new TillError("Choose how the money goes back.");
  if (!onAccount && input.method !== "cash" && !input.reference) throw new TillError("Enter the M-Pesa code or card reference for the money sent back.");

  const id = crypto.randomUUID();
  await recordSale(tx, orgId, by.deviceId ?? "back-office", {
    id,
    branchId: sale.branchId,
    soldAt: (by.now ?? new Date()).toISOString(),
    buyerPin: sale.buyerPin,
    buyerName: sale.buyerName,
    originalSaleId: sale.id,
    lines,
    payments: [onAccount ? { method: "credit", amount: total } : { method: input.method!, amount: total, providerRef: input.reference?.toUpperCase() || undefined }],
  }, by.userId);
  return { id, total, account: onAccount ? await creditAccount(tx, sale, id, total) : null };
}

export interface AccountCredit {
  customerName: string;
  /** Still owed on this invoice. */
  stillOwed: number;
  /** Money already paid for the returned goods, now free for the customer's other invoices. */
  freed: number;
}

/**
 * Take a credit note off the invoice it belongs to. Money the customer had already paid for
 * the returned goods goes back to being unused on their payments, newest first, so it can
 * settle another invoice.
 */
async function creditAccount(tx: TenantTx, sale: typeof sales.$inferSelect, creditNoteId: string, total: number): Promise<AccountCredit> {
  const [before] = await rows(tx, sql`select coalesce(sum(on_account), 0) as credited from pos.sales where original_sale_id = ${sale.id} and status = 'credit_note'`);
  const room = round2(n(sale.onAccount) - n(before?.credited));
  // Returning a discounted line in parts can round a cent or two over the invoice.
  if (total > room + 0.05) throw new TillError(`Only KES ${room.toLocaleString("en-KE")} of this invoice is on the customer's account.`);
  const credit = Math.min(total, room);
  await tx.update(sales).set({ customerId: sale.customerId, onAccount: credit.toFixed(2) }).where(eq(sales.id, creditNoteId));

  const freed = Math.max(0, round2(credit - (n(sale.onAccount) - n(sale.paidOnAccount))));
  let left = freed;
  if (left > 0) {
    const paid = await tx
      .select({ id: customerPaymentAllocations.id, amount: customerPaymentAllocations.amount })
      .from(customerPaymentAllocations)
      .innerJoin(customerPayments, eq(customerPayments.id, customerPaymentAllocations.paymentId))
      .where(eq(customerPaymentAllocations.saleId, sale.id))
      .orderBy(desc(customerPayments.receivedOn), desc(customerPayments.createdAt));
    for (const a of paid) {
      if (left <= 0) break;
      const take = Math.min(left, n(a.amount));
      const keep = round2(n(a.amount) - take);
      if (keep > 0) await tx.update(customerPaymentAllocations).set({ amount: keep.toFixed(2) }).where(eq(customerPaymentAllocations.id, a.id));
      else await tx.delete(customerPaymentAllocations).where(eq(customerPaymentAllocations.id, a.id));
      left = round2(left - take);
    }
    if (left > 0) throw new TillError("The payments on this invoice don't add up. Check the customer's payments before you credit it.");
  }
  const settled = round2(n(sale.paidOnAccount) + credit - freed);
  await tx.update(sales).set({ paidOnAccount: settled.toFixed(2) }).where(eq(sales.id, sale.id));
  const [c] = sale.customerId ? await tx.select({ name: customers.name }).from(customers).where(eq(customers.id, sale.customerId)).limit(1) : [];
  return { customerName: c?.name ?? sale.buyerName ?? "the customer", stillOwed: round2(n(sale.onAccount) - settled), freed };
}

/** For the till: the cashier's name, so receipts and Z-reports can say who served. */
export async function userName(tx: TenantTx, id: string): Promise<string | null> {
  const [u] = await tx.select({ name: user.name }).from(user).where(eq(user.id, id)).limit(1);
  return u?.name ?? null;
}
