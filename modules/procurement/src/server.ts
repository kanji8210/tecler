import { round2 } from "@tecler/core";
import {
  allocateDocNo, and, asc, desc, eq, events, goodsReceiptLines, goodsReceipts, inArray, isNull, ne, products, purchaseOrderLines, purchaseOrders, sql,
  stockMovements, supplierBills, supplierPaymentAllocations, supplierPayments, supplierReturnLines, supplierReturns, suppliers, type TenantTx,
} from "@tecler/db";
import { recordMovement } from "@tecler/module-inventory/server";
import {
  goodsReceiptInput, purchaseOrderInput, supplierBillInput, supplierInput, supplierPaymentInput, supplierReturnInput,
  type GoodsReceiptInput, type PurchaseOrderInput, type SupplierBillInput, type SupplierInput, type SupplierPaymentInput, type SupplierReturnInput,
} from "./index";

export class ProcurementError extends Error {}

const total = (lines: { quantity: number; unitCost: number }[]) => round2(lines.reduce((s, l) => s + l.quantity * l.unitCost, 0));

// ---------------------------------------------------------------------------
// Suppliers

export async function createSupplier(tx: TenantTx, orgId: string, raw: SupplierInput, createdBy?: string) {
  const s = supplierInput.parse(raw);
  const [row] = await tx.insert(suppliers).values({ orgId, ...s, createdBy: createdBy ?? null }).returning();
  return row!;
}

export async function updateSupplier(tx: TenantTx, id: string, raw: SupplierInput & { active?: boolean }) {
  const s = supplierInput.parse(raw);
  const [row] = await tx.update(suppliers).set({ ...s, ...(raw.active === undefined ? {} : { active: raw.active }) }).where(eq(suppliers.id, id)).returning();
  return row ?? null;
}

/** Suppliers with what the shop has bought from them and what is waiting on a credit. */
export async function listSuppliers(tx: TenantTx, opts: { includeInactive?: boolean } = {}) {
  return tx
    .select({
      id: suppliers.id,
      name: suppliers.name,
      contactName: suppliers.contactName,
      phone: suppliers.phone,
      email: suppliers.email,
      kraPin: suppliers.kraPin,
      paymentTermsDays: suppliers.paymentTermsDays,
      active: suppliers.active,
      purchased: sql<string>`coalesce((select sum(g.total) from inventory.goods_receipts g where g.supplier_id = "suppliers"."id"), 0)`,
      awaitingCredit: sql<string>`coalesce((select sum(r.total) from inventory.supplier_returns r where r.supplier_id = "suppliers"."id" and r.status = 'awaiting_credit'), 0)`,
      openOrders: sql<number>`(select count(*)::int from inventory.purchase_orders o where o.supplier_id = "suppliers"."id" and o.status in ('draft','sent','partly_received'))`,
      owed: sql<string>`(${owedSql(sql`"suppliers"."id"`)})`,
    })
    .from(suppliers)
    .where(opts.includeInactive ? undefined : eq(suppliers.active, true))
    .orderBy(suppliers.name);
}

export async function getSupplier(tx: TenantTx, id: string) {
  const [row] = await tx.select().from(suppliers).where(eq(suppliers.id, id)).limit(1);
  return row ?? null;
}

// ---------------------------------------------------------------------------
// Purchase orders

export async function createPurchaseOrder(tx: TenantTx, orgId: string, raw: PurchaseOrderInput, createdBy?: string) {
  const po = purchaseOrderInput.parse(raw);
  const number = await allocateDocNo(tx, orgId, "purchase_order");
  const [row] = await tx
    .insert(purchaseOrders)
    .values({
      orgId,
      branchId: po.branchId,
      supplierId: po.supplierId,
      number,
      expectedAt: po.expectedAt ?? null,
      note: po.note,
      total: total(po.lines).toFixed(2),
      createdBy: createdBy ?? null,
    })
    .returning();
  await tx.insert(purchaseOrderLines).values(
    po.lines.map((l) => ({ orgId, poId: row!.id, productId: l.productId, quantity: String(l.quantity), unitCost: l.unitCost.toFixed(2) })),
  );
  return row!;
}

export async function setPurchaseOrderStatus(tx: TenantTx, id: string, status: "sent" | "cancelled") {
  const [po] = await tx.select({ status: purchaseOrders.status }).from(purchaseOrders).where(eq(purchaseOrders.id, id)).limit(1);
  if (!po) throw new ProcurementError("Purchase order not found");
  if (status === "cancelled" && po.status !== "draft" && po.status !== "sent") throw new ProcurementError("Only orders with nothing received can be cancelled");
  if (status === "sent" && po.status !== "draft") throw new ProcurementError("Only a draft order can be marked as sent");
  await tx.update(purchaseOrders).set({ status }).where(eq(purchaseOrders.id, id));
}

export async function listPurchaseOrders(tx: TenantTx, limit = 100) {
  return tx
    .select({
      id: purchaseOrders.id,
      number: purchaseOrders.number,
      status: purchaseOrders.status,
      total: purchaseOrders.total,
      expectedAt: purchaseOrders.expectedAt,
      createdAt: purchaseOrders.createdAt,
      supplierId: purchaseOrders.supplierId,
      supplierName: suppliers.name,
    })
    .from(purchaseOrders)
    .innerJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId))
    .orderBy(desc(purchaseOrders.createdAt))
    .limit(limit);
}

export async function getPurchaseOrder(tx: TenantTx, id: string) {
  const [po] = await tx.select().from(purchaseOrders).where(eq(purchaseOrders.id, id)).limit(1);
  if (!po) return null;
  const lines = await tx
    .select({
      id: purchaseOrderLines.id,
      productId: purchaseOrderLines.productId,
      name: products.name,
      barcode: products.barcode,
      unit: products.unit,
      quantity: purchaseOrderLines.quantity,
      unitCost: purchaseOrderLines.unitCost,
      receivedQty: purchaseOrderLines.receivedQty,
    })
    .from(purchaseOrderLines)
    .innerJoin(products, eq(products.id, purchaseOrderLines.productId))
    .where(eq(purchaseOrderLines.poId, id));
  return { ...po, lines };
}

// ---------------------------------------------------------------------------
// Goods received (GRN)

/**
 * Book a delivery into stock. Adds a `receipt` movement per line, ticks off the purchase order
 * (if any) and, by default, updates each product's cost price to the delivered cost.
 */
export async function receiveGoods(tx: TenantTx, orgId: string, raw: GoodsReceiptInput, receivedBy?: string) {
  const g = goodsReceiptInput.parse(raw);
  if (g.poId) {
    const [po] = await tx.select({ status: purchaseOrders.status, supplierId: purchaseOrders.supplierId }).from(purchaseOrders).where(eq(purchaseOrders.id, g.poId)).limit(1);
    if (!po) throw new ProcurementError("Purchase order not found");
    if (po.status === "cancelled" || po.status === "received") throw new ProcurementError(`This order is already ${po.status}`);
    if (po.supplierId !== g.supplierId) throw new ProcurementError("The delivery's supplier doesn't match the order");
  }
  const number = await allocateDocNo(tx, orgId, "goods_receipt");
  const [grn] = await tx
    .insert(goodsReceipts)
    .values({
      orgId,
      branchId: g.branchId,
      supplierId: g.supplierId,
      poId: g.poId ?? null,
      number,
      supplierInvoiceNo: g.supplierInvoiceNo,
      deliveryNoteNo: g.deliveryNoteNo,
      note: g.note,
      total: total(g.lines).toFixed(2),
      receivedBy: receivedBy ?? null,
    })
    .returning();

  await tx.insert(goodsReceiptLines).values(
    g.lines.map((l) => ({
      orgId,
      receiptId: grn!.id,
      productId: l.productId,
      quantity: String(l.quantity),
      unitCost: l.unitCost.toFixed(2),
      batchNo: l.batchNo ?? null,
      expiresOn: l.expiresOn ?? null,
    })),
  );

  for (const l of g.lines) {
    await recordMovement(tx, {
      orgId,
      branchId: g.branchId,
      productId: l.productId,
      kind: "receipt",
      quantity: l.quantity,
      unitCost: l.unitCost,
      referenceType: "goods_receipt",
      referenceId: grn!.id,
      createdBy: receivedBy,
    });
    if (g.updateCostPrices) {
      await tx.update(products).set({ costPrice: l.unitCost.toFixed(2), updatedAt: new Date() }).where(eq(products.id, l.productId));
    }
  }

  if (g.poId) {
    for (const l of g.lines) {
      await tx
        .update(purchaseOrderLines)
        .set({ receivedQty: sql`${purchaseOrderLines.receivedQty} + ${String(l.quantity)}::numeric` })
        .where(and(eq(purchaseOrderLines.poId, g.poId), eq(purchaseOrderLines.productId, l.productId)));
    }
    const [left] = await tx
      .select({ open: sql<number>`count(*) filter (where ${purchaseOrderLines.receivedQty} < ${purchaseOrderLines.quantity})::int` })
      .from(purchaseOrderLines)
      .where(eq(purchaseOrderLines.poId, g.poId));
    await tx.update(purchaseOrders).set({ status: left!.open === 0 ? "received" : "partly_received" }).where(eq(purchaseOrders.id, g.poId));
  }

  await tx.insert(events).values({ orgId, type: "goods.received", payload: { receiptId: grn!.id, number, supplierId: g.supplierId, total: Number(grn!.total) } });
  return grn!;
}

export async function listGoodsReceipts(tx: TenantTx, limit = 100) {
  return tx
    .select({
      id: goodsReceipts.id,
      number: goodsReceipts.number,
      total: goodsReceipts.total,
      supplierInvoiceNo: goodsReceipts.supplierInvoiceNo,
      receivedAt: goodsReceipts.receivedAt,
      supplierName: suppliers.name,
      poNumber: purchaseOrders.number,
    })
    .from(goodsReceipts)
    .innerJoin(suppliers, eq(suppliers.id, goodsReceipts.supplierId))
    .leftJoin(purchaseOrders, eq(purchaseOrders.id, goodsReceipts.poId))
    .orderBy(desc(goodsReceipts.receivedAt))
    .limit(limit);
}

// ---------------------------------------------------------------------------
// Returns to supplier

/**
 * Send goods back to a supplier. Takes them out of stock straight away (they've left the shop)
 * and leaves the return "awaiting_credit" until the supplier credits or replaces them.
 */
export async function createSupplierReturn(tx: TenantTx, orgId: string, raw: SupplierReturnInput, createdBy?: string) {
  const r = supplierReturnInput.parse(raw);
  const ids = r.lines.map((l) => l.productId);
  const prods = await tx.select({ id: products.id, name: products.name, costPrice: products.costPrice }).from(products).where(inArray(products.id, ids));
  const byId = new Map(prods.map((p) => [p.id, p]));
  const onHandRows = await tx
    .select({ productId: stockMovements.productId, onHand: sql<string>`sum(${stockMovements.quantity})` })
    .from(stockMovements)
    .where(and(eq(stockMovements.branchId, r.branchId), inArray(stockMovements.productId, ids)))
    .groupBy(stockMovements.productId);
  const onHand = new Map(onHandRows.map((x) => [x.productId, Number(x.onHand)]));

  const lines = r.lines.map((l) => {
    const p = byId.get(l.productId);
    if (!p) throw new ProcurementError(`Unknown product ${l.productId}`);
    if ((onHand.get(l.productId) ?? 0) < l.quantity) throw new ProcurementError(`Only ${onHand.get(l.productId) ?? 0} of ${p.name} in stock to return`);
    return { productId: l.productId, quantity: l.quantity, unitCost: l.unitCost ?? Number(p.costPrice ?? 0) };
  });

  const number = await allocateDocNo(tx, orgId, "supplier_return");
  const [ret] = await tx
    .insert(supplierReturns)
    .values({
      orgId,
      branchId: r.branchId,
      supplierId: r.supplierId,
      receiptId: r.receiptId ?? null,
      number,
      reason: r.reason,
      note: r.note,
      total: total(lines).toFixed(2),
      createdBy: createdBy ?? null,
    })
    .returning();
  await tx.insert(supplierReturnLines).values(
    lines.map((l) => ({ orgId, returnId: ret!.id, productId: l.productId, quantity: String(l.quantity), unitCost: l.unitCost.toFixed(2) })),
  );
  for (const l of lines) {
    await recordMovement(tx, {
      orgId,
      branchId: r.branchId,
      productId: l.productId,
      kind: "supplier_return",
      quantity: -l.quantity,
      unitCost: l.unitCost,
      referenceType: "supplier_return",
      referenceId: ret!.id,
      note: r.reason,
      createdBy,
    });
  }
  await tx.insert(events).values({ orgId, type: "supplier.return", payload: { returnId: ret!.id, number, supplierId: r.supplierId, total: Number(ret!.total) } });
  return ret!;
}

/** Close a return once the supplier sends a credit note or replacement goods. */
export async function settleSupplierReturn(tx: TenantTx, id: string, outcome: "credited" | "replaced", supplierCreditRef?: string | null) {
  const [row] = await tx
    .update(supplierReturns)
    .set({ status: outcome, supplierCreditRef: supplierCreditRef ?? null, settledAt: new Date() })
    .where(and(eq(supplierReturns.id, id), eq(supplierReturns.status, "awaiting_credit")))
    .returning();
  if (!row) throw new ProcurementError("Return not found or already settled");
  return row;
}

export async function listSupplierReturns(tx: TenantTx, limit = 100) {
  return tx
    .select({
      id: supplierReturns.id,
      number: supplierReturns.number,
      reason: supplierReturns.reason,
      status: supplierReturns.status,
      total: supplierReturns.total,
      supplierCreditRef: supplierReturns.supplierCreditRef,
      createdAt: supplierReturns.createdAt,
      supplierName: suppliers.name,
    })
    .from(supplierReturns)
    .innerJoin(suppliers, eq(suppliers.id, supplierReturns.supplierId))
    .orderBy(desc(supplierReturns.createdAt))
    .limit(limit);
}

// ---------------------------------------------------------------------------
// Supplier bills, payments and what the shop owes

/** Today's date in Kenya, as YYYY-MM-DD. */
export const kenyaToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Nairobi" }).format(new Date());

const addDays = (iso: string, days: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

const billStatus = (total: number, paid: number) => (paid <= 0 ? "open" : paid >= total ? "paid" : "part_paid");

/** Open bills less unallocated payments less credited returns, for one supplier id expression. */
const owedSql = (supplierId: ReturnType<typeof sql>) => sql`
  coalesce((select sum(b.total - b.paid_amount) from inventory.supplier_bills b where b.supplier_id = ${supplierId} and b.status in ('open','part_paid')), 0)
  - coalesce((select sum(p.amount - coalesce((select sum(a.amount) from inventory.supplier_payment_allocations a where a.payment_id = p.id), 0))
      from inventory.supplier_payments p where p.supplier_id = ${supplierId} and p.status = 'posted'), 0)
  - coalesce((select sum(r.total) from inventory.supplier_returns r where r.supplier_id = ${supplierId} and r.status = 'credited'), 0)`;

/**
 * Enter a supplier's invoice and match it to the deliveries it charges for. The difference
 * between the invoice and the deliveries is returned as `variance` so the screen can flag it.
 */
export async function createSupplierBill(tx: TenantTx, orgId: string, raw: SupplierBillInput, createdBy?: string) {
  const b = supplierBillInput.parse(raw);
  const supplier = await getSupplier(tx, b.supplierId);
  if (!supplier) throw new ProcurementError("Supplier not found");
  if ((b.vatAmount ?? 0) > b.total) throw new ProcurementError("VAT can't be more than the invoice total");

  const [dup] = await tx
    .select({ number: supplierBills.number })
    .from(supplierBills)
    .where(and(eq(supplierBills.supplierId, b.supplierId), eq(supplierBills.supplierInvoiceNo, b.supplierInvoiceNo), ne(supplierBills.status, "void")))
    .limit(1);
  if (dup) throw new ProcurementError(`${supplier.name} invoice ${b.supplierInvoiceNo} is already entered as ${dup.number}`);

  const receiptIds = [...new Set(b.receiptIds)];
  const receipts = receiptIds.length
    ? await tx
        .select({ id: goodsReceipts.id, number: goodsReceipts.number, supplierId: goodsReceipts.supplierId, billId: goodsReceipts.billId, total: goodsReceipts.total })
        .from(goodsReceipts)
        .where(inArray(goodsReceipts.id, receiptIds))
        .for("update")
    : [];
  if (receipts.length !== receiptIds.length) throw new ProcurementError("One of the deliveries was not found");
  for (const r of receipts) {
    if (r.supplierId !== b.supplierId) throw new ProcurementError(`${r.number} was delivered by another supplier`);
    if (r.billId) throw new ProcurementError(`${r.number} is already on another bill`);
  }
  const matchedTotal = round2(receipts.reduce((s, r) => s + Number(r.total), 0));

  const dueDate = b.dueDate ?? addDays(b.invoiceDate, supplier.paymentTermsDays);
  if (dueDate < b.invoiceDate) throw new ProcurementError("The due date is before the invoice date");

  const number = await allocateDocNo(tx, orgId, "supplier_bill");
  const [bill] = await tx
    .insert(supplierBills)
    .values({
      orgId,
      branchId: b.branchId,
      supplierId: b.supplierId,
      number,
      supplierInvoiceNo: b.supplierInvoiceNo,
      invoiceDate: b.invoiceDate,
      dueDate,
      total: b.total.toFixed(2),
      vatAmount: b.vatAmount == null ? null : b.vatAmount.toFixed(2),
      note: b.note,
      createdBy: createdBy ?? null,
    })
    .returning();
  if (receiptIds.length) await tx.update(goodsReceipts).set({ billId: bill!.id }).where(inArray(goodsReceipts.id, receiptIds));

  await tx.insert(events).values({ orgId, type: "supplier.bill", payload: { billId: bill!.id, number, supplierId: b.supplierId, total: b.total, dueDate } });
  return { ...bill!, matchedTotal, variance: receipts.length ? round2(b.total - matchedTotal) : null };
}

/** Void a bill entered by mistake. Its deliveries become unbilled again. */
export async function voidSupplierBill(tx: TenantTx, id: string) {
  const [bill] = await tx.select().from(supplierBills).where(eq(supplierBills.id, id)).for("update").limit(1);
  if (!bill || bill.status === "void") throw new ProcurementError("Bill not found or already void");
  if (Number(bill.paidAmount) > 0) throw new ProcurementError("Void the payments on this bill first");
  const [row] = await tx.update(supplierBills).set({ status: "void" }).where(eq(supplierBills.id, id)).returning();
  await tx.update(goodsReceipts).set({ billId: null }).where(eq(goodsReceipts.billId, id));
  return row!;
}

export async function listSupplierBills(tx: TenantTx, opts: { supplierId?: string; openOnly?: boolean; limit?: number } = {}) {
  const where = and(
    opts.supplierId ? eq(supplierBills.supplierId, opts.supplierId) : undefined,
    opts.openOnly ? inArray(supplierBills.status, ["open", "part_paid"]) : undefined,
  );
  return tx
    .select({
      id: supplierBills.id,
      number: supplierBills.number,
      supplierId: supplierBills.supplierId,
      supplierName: suppliers.name,
      supplierInvoiceNo: supplierBills.supplierInvoiceNo,
      invoiceDate: supplierBills.invoiceDate,
      dueDate: supplierBills.dueDate,
      total: supplierBills.total,
      vatAmount: supplierBills.vatAmount,
      paidAmount: supplierBills.paidAmount,
      status: supplierBills.status,
      receipts: sql<string | null>`(select string_agg(g.number, ', ' order by g.number) from inventory.goods_receipts g where g.bill_id = ${supplierBills.id})`,
      matchedTotal: sql<string>`coalesce((select sum(g.total) from inventory.goods_receipts g where g.bill_id = ${supplierBills.id}), 0)`,
    })
    .from(supplierBills)
    .innerJoin(suppliers, eq(suppliers.id, supplierBills.supplierId))
    .where(where)
    .orderBy(opts.openOnly ? asc(supplierBills.dueDate) : desc(supplierBills.createdAt))
    .limit(opts.limit ?? 200);
}

export async function getSupplierBill(tx: TenantTx, id: string) {
  const [bill] = await tx.select().from(supplierBills).where(eq(supplierBills.id, id)).limit(1);
  if (!bill) return null;
  const supplier = await getSupplier(tx, bill.supplierId);
  const receipts = await tx
    .select({ id: goodsReceipts.id, number: goodsReceipts.number, supplierInvoiceNo: goodsReceipts.supplierInvoiceNo, total: goodsReceipts.total, receivedAt: goodsReceipts.receivedAt })
    .from(goodsReceipts)
    .where(eq(goodsReceipts.billId, id))
    .orderBy(goodsReceipts.number);
  const payments = await tx
    .select({ id: supplierPayments.id, number: supplierPayments.number, paidOn: supplierPayments.paidOn, method: supplierPayments.method, reference: supplierPayments.reference, amount: supplierPaymentAllocations.amount })
    .from(supplierPaymentAllocations)
    .innerJoin(supplierPayments, eq(supplierPayments.id, supplierPaymentAllocations.paymentId))
    .where(eq(supplierPaymentAllocations.billId, id))
    .orderBy(supplierPayments.paidOn);
  return { bill, supplier: supplier!, receipts, payments };
}

/** Deliveries not yet matched to a supplier bill (goods received, invoice not entered). */
export async function listUnbilledReceipts(tx: TenantTx, supplierId?: string) {
  return tx
    .select({
      id: goodsReceipts.id,
      number: goodsReceipts.number,
      supplierId: goodsReceipts.supplierId,
      supplierName: suppliers.name,
      supplierInvoiceNo: goodsReceipts.supplierInvoiceNo,
      total: goodsReceipts.total,
      receivedAt: goodsReceipts.receivedAt,
    })
    .from(goodsReceipts)
    .innerJoin(suppliers, eq(suppliers.id, goodsReceipts.supplierId))
    .where(and(isNull(goodsReceipts.billId), supplierId ? eq(goodsReceipts.supplierId, supplierId) : undefined))
    .orderBy(asc(goodsReceipts.receivedAt));
}

/**
 * Spread `available` over the supplier's open bills: the ones asked for, or oldest due first.
 * Bills are locked so two payments can't settle the same amount twice.
 */
async function allocate(
  tx: TenantTx,
  orgId: string,
  supplierId: string,
  paymentId: string,
  available: number,
  requested: { billId: string; amount: number }[],
) {
  const open = await tx
    .select({ id: supplierBills.id, number: supplierBills.number, total: supplierBills.total, paidAmount: supplierBills.paidAmount })
    .from(supplierBills)
    .where(and(eq(supplierBills.supplierId, supplierId), inArray(supplierBills.status, ["open", "part_paid"])))
    .orderBy(asc(supplierBills.dueDate), asc(supplierBills.invoiceDate), asc(supplierBills.number))
    .for("update");
  const outstanding = new Map(open.map((b) => [b.id, round2(Number(b.total) - Number(b.paidAmount))]));

  let plan: { billId: string; amount: number }[];
  if (requested.length) {
    if (new Set(requested.map((r) => r.billId)).size !== requested.length) throw new ProcurementError("A bill is listed twice");
    for (const r of requested) {
      const left = outstanding.get(r.billId);
      if (left === undefined) throw new ProcurementError("One of the bills is not open for this supplier");
      if (r.amount > left) throw new ProcurementError(`That is more than the ${left.toFixed(2)} still owed on the bill`);
    }
    if (round2(requested.reduce((s, r) => s + r.amount, 0)) > available) throw new ProcurementError("The amounts on the bills add up to more than the payment");
    plan = requested;
  } else {
    plan = [];
    let left = available;
    for (const b of open) {
      if (left <= 0) break;
      const take = round2(Math.min(left, outstanding.get(b.id)!));
      if (take > 0) plan.push({ billId: b.id, amount: take });
      left = round2(left - take);
    }
  }

  if (plan.length) {
    await tx.insert(supplierPaymentAllocations).values(plan.map((a) => ({ orgId, paymentId, billId: a.billId, amount: a.amount.toFixed(2) })));
    for (const a of plan) {
      const b = open.find((x) => x.id === a.billId)!;
      const paid = round2(Number(b.paidAmount) + a.amount);
      await tx.update(supplierBills).set({ paidAmount: paid.toFixed(2), status: billStatus(Number(b.total), paid) }).where(eq(supplierBills.id, a.billId));
    }
  }
  return round2(plan.reduce((s, a) => s + a.amount, 0));
}

/** Record money paid to a supplier and settle bills with it. What is left stays on account. */
export async function recordSupplierPayment(tx: TenantTx, orgId: string, raw: SupplierPaymentInput, createdBy?: string) {
  const p = supplierPaymentInput.parse(raw);
  const supplier = await getSupplier(tx, p.supplierId);
  if (!supplier) throw new ProcurementError("Supplier not found");
  if (p.method !== "cash" && !p.reference) throw new ProcurementError("Enter the M-Pesa code, bank reference or cheque number");

  const number = await allocateDocNo(tx, orgId, "supplier_payment");
  const [payment] = await tx
    .insert(supplierPayments)
    .values({
      orgId,
      supplierId: p.supplierId,
      number,
      paidOn: p.paidOn,
      method: p.method,
      reference: p.reference ? p.reference.toUpperCase() : null,
      amount: p.amount.toFixed(2),
      note: p.note,
      createdBy: createdBy ?? null,
    })
    .returning();
  const allocated = await allocate(tx, orgId, p.supplierId, payment!.id, p.amount, p.allocations);

  await tx.insert(events).values({ orgId, type: "supplier.payment", payload: { paymentId: payment!.id, number, supplierId: p.supplierId, amount: p.amount, method: p.method } });
  return { ...payment!, allocated, onAccount: round2(p.amount - allocated) };
}

/** Use what is left of an earlier payment (money on account) to settle open bills, oldest first. */
export async function applyPaymentOnAccount(tx: TenantTx, orgId: string, paymentId: string) {
  const [payment] = await tx.select().from(supplierPayments).where(eq(supplierPayments.id, paymentId)).for("update").limit(1);
  if (!payment || payment.status !== "posted") throw new ProcurementError("Payment not found or void");
  const [used] = await tx
    .select({ total: sql<string>`coalesce(sum(${supplierPaymentAllocations.amount}), 0)` })
    .from(supplierPaymentAllocations)
    .where(eq(supplierPaymentAllocations.paymentId, paymentId));
  const left = round2(Number(payment.amount) - Number(used!.total));
  if (left <= 0) throw new ProcurementError("Nothing is left on this payment");
  const allocated = await allocate(tx, orgId, payment.supplierId, paymentId, left, []);
  return { allocated, onAccount: round2(left - allocated) };
}

/** Void a payment entered by mistake. The bills it settled are owed again. */
export async function voidSupplierPayment(tx: TenantTx, id: string) {
  const [payment] = await tx.select().from(supplierPayments).where(eq(supplierPayments.id, id)).for("update").limit(1);
  if (!payment || payment.status !== "posted") throw new ProcurementError("Payment not found or already void");
  const allocs = await tx.select().from(supplierPaymentAllocations).where(eq(supplierPaymentAllocations.paymentId, id));
  for (const a of allocs) {
    const [b] = await tx.select().from(supplierBills).where(eq(supplierBills.id, a.billId)).for("update").limit(1);
    const paid = round2(Number(b!.paidAmount) - Number(a.amount));
    await tx.update(supplierBills).set({ paidAmount: paid.toFixed(2), status: billStatus(Number(b!.total), paid) }).where(eq(supplierBills.id, a.billId));
  }
  await tx.delete(supplierPaymentAllocations).where(eq(supplierPaymentAllocations.paymentId, id));
  const [row] = await tx.update(supplierPayments).set({ status: "void" }).where(eq(supplierPayments.id, id)).returning();
  return row!;
}

export async function listSupplierPayments(tx: TenantTx, opts: { supplierId?: string; limit?: number } = {}) {
  return tx
    .select({
      id: supplierPayments.id,
      number: supplierPayments.number,
      supplierId: supplierPayments.supplierId,
      supplierName: suppliers.name,
      paidOn: supplierPayments.paidOn,
      method: supplierPayments.method,
      reference: supplierPayments.reference,
      amount: supplierPayments.amount,
      status: supplierPayments.status,
      allocated: sql<string>`coalesce((select sum(a.amount) from inventory.supplier_payment_allocations a where a.payment_id = ${supplierPayments.id}), 0)`,
      bills: sql<string | null>`(select string_agg(b.number, ', ' order by b.number) from inventory.supplier_payment_allocations a join inventory.supplier_bills b on b.id = a.bill_id where a.payment_id = ${supplierPayments.id})`,
    })
    .from(supplierPayments)
    .innerJoin(suppliers, eq(suppliers.id, supplierPayments.supplierId))
    .where(opts.supplierId ? eq(supplierPayments.supplierId, opts.supplierId) : undefined)
    .orderBy(desc(supplierPayments.paidOn), desc(supplierPayments.createdAt))
    .limit(opts.limit ?? 200);
}

export async function getSupplierPayment(tx: TenantTx, id: string) {
  const [payment] = await tx.select().from(supplierPayments).where(eq(supplierPayments.id, id)).limit(1);
  if (!payment) return null;
  const supplier = await getSupplier(tx, payment.supplierId);
  const bills = await tx
    .select({ id: supplierBills.id, number: supplierBills.number, supplierInvoiceNo: supplierBills.supplierInvoiceNo, invoiceDate: supplierBills.invoiceDate, total: supplierBills.total, amount: supplierPaymentAllocations.amount })
    .from(supplierPaymentAllocations)
    .innerJoin(supplierBills, eq(supplierBills.id, supplierPaymentAllocations.billId))
    .where(eq(supplierPaymentAllocations.paymentId, id))
    .orderBy(supplierBills.invoiceDate);
  return { payment, supplier: supplier!, bills };
}

export interface SupplierAgeing {
  supplierId: string;
  supplierName: string;
  phone: string | null;
  notDue: number;
  days1to30: number;
  days31to60: number;
  days61to90: number;
  over90: number;
  /** Payments not yet matched to a bill, plus credited returns. Shown as a negative. */
  credits: number;
  balance: number;
  unbilled: number;
}

/**
 * What the shop owes each supplier as of a date, split by how far past the due date each
 * bill is. Suppliers with nothing owed, no credits and no unbilled deliveries are left out.
 */
export async function payablesAgeing(tx: TenantTx, asOf: string = kenyaToday()): Promise<SupplierAgeing[]> {
  const bucket = (cond: ReturnType<typeof sql>) =>
    sql<string>`coalesce((select sum(b.total - b.paid_amount) from inventory.supplier_bills b
      where b.supplier_id = "suppliers"."id" and b.status in ('open','part_paid') and ${cond}), 0)`;
  const age = sql`(${asOf}::date - b.due_date)`;
  const rows = await tx
    .select({
      supplierId: suppliers.id,
      supplierName: suppliers.name,
      phone: suppliers.phone,
      notDue: bucket(sql`${age} <= 0`),
      days1to30: bucket(sql`${age} between 1 and 30`),
      days31to60: bucket(sql`${age} between 31 and 60`),
      days61to90: bucket(sql`${age} between 61 and 90`),
      over90: bucket(sql`${age} > 90`),
      owed: sql<string>`(${owedSql(sql`"suppliers"."id"`)})`,
      unbilled: sql<string>`coalesce((select sum(g.total) from inventory.goods_receipts g where g.supplier_id = "suppliers"."id" and g.bill_id is null), 0)`,
    })
    .from(suppliers)
    .orderBy(suppliers.name);
  return rows
    .map((r) => {
      const buckets = [r.notDue, r.days1to30, r.days31to60, r.days61to90, r.over90].map(Number);
      const balance = round2(Number(r.owed));
      return {
        supplierId: r.supplierId,
        supplierName: r.supplierName,
        phone: r.phone,
        notDue: buckets[0]!,
        days1to30: buckets[1]!,
        days31to60: buckets[2]!,
        days61to90: buckets[3]!,
        over90: buckets[4]!,
        credits: round2(balance - buckets.reduce((s, n) => s + n, 0)),
        balance,
        unbilled: Number(r.unbilled),
      };
    })
    .filter((r) => r.balance !== 0 || r.credits !== 0 || r.unbilled !== 0 || r.notDue !== 0);
}

export interface StatementEntry {
  date: string;
  kind: "bill" | "payment" | "credit";
  id: string;
  number: string;
  detail: string;
  /** Positive adds to what the shop owes, negative reduces it. */
  amount: number;
  balance: number;
}

/** A supplier's account: bills, payments and credit notes in date order with a running balance. */
export async function supplierStatement(tx: TenantTx, supplierId: string, opts: { from?: string; to?: string } = {}) {
  const supplier = await getSupplier(tx, supplierId);
  if (!supplier) throw new ProcurementError("Supplier not found");
  const to = opts.to ?? kenyaToday();
  const from = opts.from ?? addDays(to, -90);

  const bills = await tx
    .select({ id: supplierBills.id, date: supplierBills.invoiceDate, number: supplierBills.number, ref: supplierBills.supplierInvoiceNo, amount: supplierBills.total, createdAt: supplierBills.createdAt })
    .from(supplierBills)
    .where(and(eq(supplierBills.supplierId, supplierId), ne(supplierBills.status, "void")));
  const pays = await tx
    .select({ id: supplierPayments.id, date: supplierPayments.paidOn, number: supplierPayments.number, method: supplierPayments.method, ref: supplierPayments.reference, amount: supplierPayments.amount, createdAt: supplierPayments.createdAt })
    .from(supplierPayments)
    .where(and(eq(supplierPayments.supplierId, supplierId), eq(supplierPayments.status, "posted")));
  const credits = await tx
    .select({
      id: supplierReturns.id,
      date: sql<string>`to_char(coalesce(${supplierReturns.settledAt}, ${supplierReturns.createdAt}) at time zone 'Africa/Nairobi', 'YYYY-MM-DD')`,
      number: supplierReturns.number,
      ref: supplierReturns.supplierCreditRef,
      amount: supplierReturns.total,
      createdAt: supplierReturns.createdAt,
    })
    .from(supplierReturns)
    .where(and(eq(supplierReturns.supplierId, supplierId), eq(supplierReturns.status, "credited")));

  const all = [
    ...bills.map((b) => ({ date: b.date, kind: "bill" as const, id: b.id, number: b.number, detail: `Invoice ${b.ref}`, amount: Number(b.amount), at: b.createdAt })),
    ...pays.map((p) => ({ date: p.date, kind: "payment" as const, id: p.id, number: p.number, detail: [p.method, p.ref].filter(Boolean).join(" "), amount: -Number(p.amount), at: p.createdAt })),
    ...credits.map((c) => ({ date: c.date, kind: "credit" as const, id: c.id, number: c.number, detail: c.ref ? `Credit note ${c.ref}` : "Goods returned", amount: -Number(c.amount), at: c.createdAt })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.at.getTime() - b.at.getTime());

  const opening = round2(all.filter((e) => e.date < from).reduce((s, e) => s + e.amount, 0));
  let running = opening;
  const entries: StatementEntry[] = all
    .filter((e) => e.date >= from && e.date <= to)
    .map(({ at: _at, ...e }) => {
      running = round2(running + e.amount);
      return { ...e, balance: running };
    });
  const ageing = (await payablesAgeing(tx, to)).find((r) => r.supplierId === supplierId) ?? null;
  return { supplier, from, to, opening, entries, closing: running, ageing };
}
