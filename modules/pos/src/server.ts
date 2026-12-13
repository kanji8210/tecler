import { computeSaleTotals, round2 } from "@tecler/core";
import { linkRequestsToSale } from "./payments";
import { and, eq, events, inArray, invoiceCounters, payments, products, saleLines, sales, sql, type TenantTx } from "@tecler/db";
import { recordMovement } from "@tecler/module-inventory/server";
import { syncedSale, type SyncedSale } from "./index";

export interface RecordResult {
  id: string;
  status: "created" | "duplicate";
  total: number;
  warnings: string[];
}

/**
 * Record a sale pushed from a till. Idempotent by sale id, so a till can
 * safely retry after a dropped connection. Writes the sale, its lines and payments,
 * stock movements, and a `sale.completed` event in ONE transaction.
 */
export async function recordSale(tx: TenantTx, orgId: string, deviceId: string, raw: SyncedSale, cashierId?: string): Promise<RecordResult> {
  const sale = syncedSale.parse(raw);
  const totals = computeSaleTotals(sale.lines.map((l) => ({ ...l, itemCode: l.itemCode, classCode: l.classCode })));
  const isCredit = Boolean(sale.originalSaleId);
  const warnings: string[] = [];

  const paid = round2(sale.payments.reduce((s, p) => s + p.amount, 0));
  if (paid + 0.005 < totals.total) warnings.push(`Paid ${paid} is less than total ${totals.total}`);

  const inserted = await tx
    .insert(sales)
    .values({
      id: sale.id,
      orgId,
      branchId: sale.branchId,
      deviceId,
      cashierId: cashierId ?? null,
      status: isCredit ? "credit_note" : "completed",
      originalSaleId: sale.originalSaleId ?? null,
      buyerPin: sale.buyerPin?.toUpperCase() ?? null,
      buyerName: sale.buyerName ?? null,
      totalTaxable: totals.totalTaxable.toFixed(2),
      totalTax: totals.totalTax.toFixed(2),
      total: totals.total.toFixed(2),
      soldAt: new Date(sale.soldAt),
    })
    .onConflictDoNothing({ target: sales.id })
    .returning({ id: sales.id });

  if (inserted.length === 0) return { id: sale.id, status: "duplicate", total: totals.total, warnings };

  // Keep each line's section as it was at the time of sale.
  const productIds = [...new Set(sale.lines.flatMap((l) => (l.productId ? [l.productId] : [])))];
  const sectionOf = new Map(
    productIds.length
      ? (await tx.select({ id: products.id, sectionId: products.sectionId }).from(products).where(inArray(products.id, productIds))).map((p) => [p.id, p.sectionId])
      : [],
  );

  await tx.insert(saleLines).values(
    sale.lines.map((l, i) => ({
      orgId,
      saleId: sale.id,
      lineNo: i + 1,
      productId: l.productId ?? null,
      sectionId: (l.productId && sectionOf.get(l.productId)) || null,
      name: l.name,
      itemCode: l.itemCode || null,
      classCode: l.classCode || null,
      taxType: l.taxType,
      unitPrice: l.unitPrice.toFixed(2),
      quantity: String(l.quantity),
      discount: (l.discount ?? 0).toFixed(2),
      taxable: totals.lines[i]!.taxable.toFixed(2),
      tax: totals.lines[i]!.tax.toFixed(2),
      total: totals.lines[i]!.total.toFixed(2),
    })),
  );

  await tx.insert(payments).values(
    sale.payments.map((p) => ({ orgId, saleId: sale.id, method: p.method, amount: p.amount.toFixed(2), providerRef: p.providerRef ?? null })),
  );
  const requestIds = sale.payments.flatMap((p) => (p.requestId ? [p.requestId] : []));
  if (requestIds.length) warnings.push(...(await linkRequestsToSale(tx, sale.id, requestIds)));

  for (const l of sale.lines) {
    if (!l.productId) continue;
    await recordMovement(tx, {
      orgId,
      branchId: sale.branchId,
      productId: l.productId,
      kind: isCredit ? "return" : "sale",
      quantity: isCredit ? l.quantity : -l.quantity,
      referenceType: "sale",
      referenceId: sale.id,
      createdBy: cashierId,
    });
  }

  await tx.insert(events).values({
    orgId,
    type: isCredit ? "sale.credit_note" : "sale.completed",
    payload: { saleId: sale.id, branchId: sale.branchId, total: totals.total },
  });

  return { id: sale.id, status: "created", total: totals.total, warnings };
}

/**
 * Allocate the next eTIMS invoice number for a branch. The counter row is locked
 * until the transaction ends, so numbers are gapless even with parallel workers.
 * Call it in the same transaction that stores the signed receipt.
 */
export async function allocateInvoiceNo(tx: TenantTx, orgId: string, branchId: string): Promise<number> {
  await tx.insert(invoiceCounters).values({ orgId, branchId, nextNo: 1 }).onConflictDoNothing();
  const [row] = await tx
    .update(invoiceCounters)
    .set({ nextNo: sql`${invoiceCounters.nextNo} + 1` })
    .where(and(eq(invoiceCounters.orgId, orgId), eq(invoiceCounters.branchId, branchId)))
    .returning({ next: invoiceCounters.nextNo });
  return row!.next - 1;
}

export async function recentSales(tx: TenantTx, limit = 50) {
  return tx.select().from(sales).orderBy(sql`${sales.soldAt} desc`).limit(limit);
}
