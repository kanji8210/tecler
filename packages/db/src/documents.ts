import { and, eq, sql } from "drizzle-orm";
import { documentCounters } from "./schema";
import type { TenantTx } from "./tenant";

/** Document types with their own running number, and the prefix printed before it. */
export const DOC_PREFIX = {
  purchase_order: "PO",
  goods_receipt: "GRN",
  supplier_return: "RTS",
  stock_adjustment: "ADJ",
  delivery_note: "DN",
  quotation: "QT",
  supplier_bill: "BILL",
  supplier_payment: "PAY",
  customer_payment: "RCT",
  shift: "Z",
} as const;
export type DocType = keyof typeof DOC_PREFIX;

export function formatDocNo(type: DocType, n: number) {
  return `${DOC_PREFIX[type]}-${String(n).padStart(5, "0")}`;
}

/**
 * Next number for a document type in this shop, e.g. "PO-00012". The counter row stays
 * locked until the transaction ends, so numbers never repeat or skip.
 */
export async function allocateDocNo(tx: TenantTx, orgId: string, type: DocType): Promise<string> {
  await tx.insert(documentCounters).values({ orgId, docType: type, nextNo: 1 }).onConflictDoNothing();
  const [row] = await tx
    .update(documentCounters)
    .set({ nextNo: sql`${documentCounters.nextNo} + 1` })
    .where(and(eq(documentCounters.orgId, orgId), eq(documentCounters.docType, type)))
    .returning({ next: documentCounters.nextNo });
  return formatDocNo(type, row!.next - 1);
}
