"use server";
import { and, eq, getDb, inArray, isNull, sales, withTenant } from "@tecler/db";
import { can, requireShop } from "@/lib/session";

/** The original of a signed invoice or credit note went to the printer. Later prints are marked "Copy". */
export async function originalPrinted(saleId: string): Promise<void> {
  const shop = await requireShop();
  if (!can(shop, "pos.reports") || !/^[0-9a-f-]{36}$/i.test(saleId) || shop.branches.length === 0) return;
  await withTenant(getDb(), shop.orgId, (tx) =>
    tx.update(sales).set({ originalPrintedAt: new Date() })
      .where(and(eq(sales.id, saleId), eq(sales.etimsStatus, "signed"), isNull(sales.originalPrintedAt), inArray(sales.branchId, shop.branches.map((b) => b.id)))),
  );
}
