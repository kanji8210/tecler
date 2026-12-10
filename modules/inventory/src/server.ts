import { and, eq, products, sql, stockMovements, type TenantTx } from "@tecler/db";
import { productInput, type ProductInput } from "./index";


export type MovementKind = (typeof stockMovements.$inferInsert)["kind"];

export async function createProduct(tx: TenantTx, orgId: string, input: ProductInput) {
  const p = productInput.parse(input);
  const [row] = await tx
    .insert(products)
    .values({
      orgId,
      name: p.name,
      barcode: p.barcode ?? null,
      itemCode: p.itemCode ?? null,
      classCode: p.classCode ?? null,
      taxType: p.taxType,
      unit: p.unit,
      unitPrice: p.unitPrice.toFixed(2),
      costPrice: p.costPrice == null ? null : p.costPrice.toFixed(2),
      reorderLevel: p.reorderLevel == null ? null : String(p.reorderLevel),
    })
    .returning();
  return row!;
}

export async function listProducts(tx: TenantTx, search?: string) {
  const where = search
    ? sql`${products.active} and (${products.name} ilike ${"%" + search + "%"} or ${products.barcode} = ${search})`
    : eq(products.active, true);
  return tx.select().from(products).where(where).orderBy(products.name).limit(500);
}

export async function findByBarcode(tx: TenantTx, barcode: string) {
  const [row] = await tx.select().from(products).where(and(eq(products.barcode, barcode), eq(products.active, true))).limit(1);
  return row ?? null;
}

export interface MovementInput {
  orgId: string;
  branchId: string;
  productId: string;
  kind: MovementKind;
  quantity: number;
  unitCost?: number;
  referenceType?: string;
  referenceId?: string;
  note?: string;
  createdBy?: string;
}

/** The only way stock changes: append a movement to the ledger. */
export async function recordMovement(tx: TenantTx, m: MovementInput) {
  await tx.insert(stockMovements).values({
    orgId: m.orgId,
    branchId: m.branchId,
    productId: m.productId,
    kind: m.kind,
    quantity: String(m.quantity),
    unitCost: m.unitCost == null ? null : m.unitCost.toFixed(2),
    referenceType: m.referenceType ?? null,
    referenceId: m.referenceId ?? null,
    note: m.note ?? null,
    createdBy: m.createdBy ?? null,
  });
}

/** Current on-hand quantity per product for a branch. */
export async function stockLevels(tx: TenantTx, branchId: string) {
  const rows = await tx
    .select({
      productId: stockMovements.productId,
      onHand: sql<string>`sum(${stockMovements.quantity})`,
    })
    .from(stockMovements)
    .where(eq(stockMovements.branchId, branchId))
    .groupBy(stockMovements.productId);
  return new Map(rows.map((r) => [r.productId, Number(r.onHand)]));
}
