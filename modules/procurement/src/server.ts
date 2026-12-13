import { round2 } from "@tecler/core";
import {
  allocateDocNo, and, desc, eq, events, goodsReceiptLines, goodsReceipts, inArray, products, purchaseOrderLines, purchaseOrders, sql,
  stockMovements, supplierReturnLines, supplierReturns, suppliers, type TenantTx,
} from "@tecler/db";
import { recordMovement } from "@tecler/module-inventory/server";
import {
  goodsReceiptInput, purchaseOrderInput, supplierInput, supplierReturnInput,
  type GoodsReceiptInput, type PurchaseOrderInput, type SupplierInput, type SupplierReturnInput,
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
    .set({ status: outcome, supplierCreditRef: supplierCreditRef ?? null })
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
