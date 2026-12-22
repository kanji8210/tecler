import { round2 } from "@tecler/core";
import {
  allocateDocNo, and, asc, desc, eq, events, inArray, products, sections, sql, staffCharges, stockAdjustmentLines, stockAdjustments, stockMovements, user, type TenantTx,
} from "@tecler/db";
import { ADJUSTMENT_REASONS, STARTER_SECTIONS, adjustmentInput, productInput, sectionName, type AdjustmentInput, type ChargeStatus, type ProductInput } from "./index";
import { ProductError, duplicateBarcode } from "./errors";


export type MovementKind = (typeof stockMovements.$inferInsert)["kind"];

export async function createProduct(tx: TenantTx, orgId: string, input: ProductInput) {
  const p = productInput.parse(input);
  if (p.sectionId) await ensureSection(tx, p.sectionId);
  if (p.barcode) {
    // Look first, so the message can name the product that has it. The unique index still guards races.
    const [taken] = await tx.select({ name: products.name }).from(products).where(eq(products.barcode, p.barcode)).limit(1);
    if (taken) throw duplicateBarcode(p.barcode, taken.name);
  }
  const [row] = await tx
    .insert(products)
    .values({
      orgId,
      name: p.name,
      barcode: p.barcode || null,
      itemCode: p.itemCode ?? null,
      classCode: p.classCode ?? null,
      taxType: p.taxType,
      unit: p.unit,
      unitPrice: p.unitPrice.toFixed(2),
      costPrice: p.costPrice == null ? null : p.costPrice.toFixed(2),
      reorderLevel: p.reorderLevel == null ? null : String(p.reorderLevel),
      sectionId: p.sectionId ?? null,
    })
    .returning();
  return row!;
}

/* ---------- Sections ---------- */

/**
 * Foreign keys are checked without row-level security, so confirm the section is
 * visible to this shop before pointing anything at it.
 */
async function ensureSection(tx: TenantTx, id: string) {
  const [row] = await tx.select({ id: sections.id }).from(sections).where(eq(sections.id, id)).limit(1);
  if (!row) throw new ProductError("That section doesn't exist any more. Refresh the page and choose another.", "sectionId");
}

export interface SectionRow { id: string; name: string; active: boolean; sortOrder: number; products: number }

/** The shop's sections, active first, with how many active products are in each. */
export async function listSections(tx: TenantTx, opts: { includeArchived?: boolean } = {}): Promise<SectionRow[]> {
  const rows = await tx
    .select({
      id: sections.id,
      name: sections.name,
      active: sections.active,
      sortOrder: sections.sortOrder,
      products: sql<number>`(select count(*)::int from inventory.products p where p.section_id = "inventory"."sections"."id" and p.active)`,
    })
    .from(sections)
    .where(opts.includeArchived ? undefined : eq(sections.active, true))
    .orderBy(desc(sections.active), asc(sections.sortOrder), asc(sections.name));
  return rows.map((r) => ({ ...r, products: Number(r.products) }));
}

const duplicateName = (e: unknown) => e instanceof Error && /sections_org_name_uq/.test(`${e.message} ${String((e as { cause?: unknown }).cause ?? "")}`);

export async function createSection(tx: TenantTx, orgId: string, name: unknown) {
  const n = sectionName.parse(name);
  const [last] = await tx.select({ max: sql<number>`coalesce(max(${sections.sortOrder}), 0)::int` }).from(sections);
  try {
    const [row] = await tx.insert(sections).values({ orgId, name: n, sortOrder: Number(last?.max ?? 0) + 1 }).returning();
    return row!;
  } catch (e) {
    if (duplicateName(e)) throw new Error("A section with that name already exists.");
    throw e;
  }
}

export async function renameSection(tx: TenantTx, id: string, name: unknown) {
  const n = sectionName.parse(name);
  try {
    await tx.update(sections).set({ name: n }).where(eq(sections.id, id));
  } catch (e) {
    if (duplicateName(e)) throw new Error("A section with that name already exists.");
    throw e;
  }
}

/** Archive hides a section from pickers; its products and past sales keep it. */
export async function setSectionActive(tx: TenantTx, id: string, active: boolean) {
  await tx.update(sections).set({ active }).where(eq(sections.id, id));
}

/** Add the starter sections the shop doesn't have yet. Returns how many were added. */
export async function addStarterSections(tx: TenantTx, orgId: string): Promise<number> {
  const have = new Set((await tx.select({ name: sections.name }).from(sections)).map((r) => r.name.toLowerCase()));
  const missing = STARTER_SECTIONS.filter((n) => !have.has(n.toLowerCase()));
  if (!missing.length) return 0;
  const [last] = await tx.select({ max: sql<number>`coalesce(max(${sections.sortOrder}), 0)::int` }).from(sections);
  const start = Number(last?.max ?? 0);
  await tx.insert(sections).values(missing.map((name, i) => ({ orgId, name, sortOrder: start + i + 1 })));
  return missing.length;
}

/** Put several products in one section at once, or take them out of any section (null). */
export async function assignSection(tx: TenantTx, productIds: string[], sectionId: string | null): Promise<number> {
  if (!productIds.length) return 0;
  if (sectionId) await ensureSection(tx, sectionId);
  const r = await tx
    .update(products)
    .set({ sectionId, updatedAt: new Date() })
    .where(inArray(products.id, productIds))
    .returning({ id: products.id });
  return r.length;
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

// ---------------------------------------------------------------------------
// Stock adjustments: spoilage, breakages, expiries, theft, found stock.

export interface AdjustmentResult {
  id: string;
  number: string;
  totalCost: number;
  chargeId: string | null;
}

/**
 * Write stock off (or back on) with a reason. One adjustment document, one ledger movement per
 * line, and optionally a charge against the staff member responsible, all in one transaction.
 */
export async function createAdjustment(tx: TenantTx, orgId: string, raw: AdjustmentInput, createdBy?: string): Promise<AdjustmentResult> {
  const a = adjustmentInput.parse(raw);
  const sign = ADJUSTMENT_REASONS[a.reason].sign;
  const ids = a.lines.map((l) => l.productId);
  const prods = await tx.select({ id: products.id, costPrice: products.costPrice, unitPrice: products.unitPrice }).from(products).where(inArray(products.id, ids));
  const byId = new Map(prods.map((p) => [p.id, p]));

  const lines = a.lines.map((l) => {
    const p = byId.get(l.productId);
    if (!p) throw new Error(`Unknown product ${l.productId}`);
    const qty = sign === 0 ? l.quantity : sign * Math.abs(l.quantity);
    const unitCost = l.unitCost ?? Number(p.costPrice ?? 0);
    return { productId: l.productId, qty, unitCost, unitPrice: Number(p.unitPrice) };
  });
  const totalCost = round2(lines.reduce((s, l) => s + l.qty * l.unitCost, 0));
  const number = await allocateDocNo(tx, orgId, "stock_adjustment");

  const [doc] = await tx
    .insert(stockAdjustments)
    .values({
      orgId,
      branchId: a.branchId,
      number,
      reason: a.reason,
      note: a.note ?? null,
      totalCost: totalCost.toFixed(2),
      responsibleUserId: a.chargeTo?.userId ?? null,
      createdBy: createdBy ?? null,
    })
    .returning({ id: stockAdjustments.id });

  await tx.insert(stockAdjustmentLines).values(
    lines.map((l) => ({ orgId, adjustmentId: doc!.id, productId: l.productId, quantity: String(l.qty), unitCost: l.unitCost.toFixed(2) })),
  );
  for (const l of lines) {
    await recordMovement(tx, {
      orgId,
      branchId: a.branchId,
      productId: l.productId,
      kind: l.qty < 0 && a.reason !== "count_correction" ? "disposal" : "adjustment",
      quantity: l.qty,
      unitCost: l.unitCost,
      referenceType: "stock_adjustment",
      referenceId: doc!.id,
      note: a.reason,
      createdBy,
    });
  }

  let chargeId: string | null = null;
  if (a.chargeTo) {
    const lost = lines.filter((l) => l.qty < 0);
    const amount =
      a.chargeTo.basis === "amount"
        ? (a.chargeTo.amount ?? 0)
        : round2(lost.reduce((s, l) => s + Math.abs(l.qty) * (a.chargeTo!.basis === "price" ? l.unitPrice : l.unitCost), 0));
    if (amount > 0) {
      const [c] = await tx
        .insert(staffCharges)
        .values({
          orgId,
          userId: a.chargeTo.userId,
          branchId: a.branchId,
          adjustmentId: doc!.id,
          amount: amount.toFixed(2),
          reason: `${ADJUSTMENT_REASONS[a.reason].label} · ${number}${a.note ? ` · ${a.note}` : ""}`,
          createdBy: createdBy ?? null,
        })
        .returning({ id: staffCharges.id });
      chargeId = c!.id;
    }
  }

  await tx.insert(events).values({ orgId, type: "stock.adjusted", payload: { adjustmentId: doc!.id, number, reason: a.reason, totalCost, chargeId } });
  return { id: doc!.id, number, totalCost, chargeId };
}

export async function listAdjustments(tx: TenantTx, limit = 100) {
  return tx
    .select({
      id: stockAdjustments.id,
      number: stockAdjustments.number,
      reason: stockAdjustments.reason,
      note: stockAdjustments.note,
      totalCost: stockAdjustments.totalCost,
      createdAt: stockAdjustments.createdAt,
      createdByName: user.name,
      responsibleUserId: stockAdjustments.responsibleUserId,
    })
    .from(stockAdjustments)
    .leftJoin(user, eq(user.id, stockAdjustments.createdBy))
    .orderBy(desc(stockAdjustments.createdAt))
    .limit(limit);
}

/** Losses by reason over the last `days` days, valued at cost (positive numbers). */
export async function lossSummary(tx: TenantTx, days = 30) {
  const rows = await tx
    .select({ reason: stockAdjustments.reason, value: sql<string>`-sum(${stockAdjustments.totalCost})`, count: sql<number>`count(*)::int` })
    .from(stockAdjustments)
    .where(sql`${stockAdjustments.createdAt} > now() - make_interval(days => ${days}) and ${stockAdjustments.totalCost} < 0`)
    .groupBy(stockAdjustments.reason);
  return rows.map((r) => ({ reason: r.reason, value: Number(r.value), count: r.count }));
}

// ---------------------------------------------------------------------------
// Staff charges

export async function listStaffCharges(tx: TenantTx, filter: { status?: ChargeStatus; userId?: string } = {}) {
  const conds = [
    filter.status ? eq(staffCharges.status, filter.status) : undefined,
    filter.userId ? eq(staffCharges.userId, filter.userId) : undefined,
  ].filter(Boolean);
  return tx
    .select({
      id: staffCharges.id,
      userId: staffCharges.userId,
      userName: user.name,
      amount: staffCharges.amount,
      reason: staffCharges.reason,
      staffResponse: staffCharges.staffResponse,
      status: staffCharges.status,
      adjustmentId: staffCharges.adjustmentId,
      createdAt: staffCharges.createdAt,
      settledAt: staffCharges.settledAt,
    })
    .from(staffCharges)
    .leftJoin(user, eq(user.id, staffCharges.userId))
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(staffCharges.createdAt))
    .limit(200);
}

/** Record the staff member's explanation, then settle: deducted from pay, paid in cash, or waived. */
export async function updateStaffCharge(
  tx: TenantTx,
  id: string,
  change: { staffResponse?: string | null; status?: ChargeStatus },
  by: string,
) {
  const settled = change.status && change.status !== "open";
  const [row] = await tx
    .update(staffCharges)
    .set({
      ...(change.staffResponse !== undefined ? { staffResponse: change.staffResponse } : {}),
      ...(change.status ? { status: change.status } : {}),
      ...(settled ? { settledBy: by, settledAt: new Date() } : {}),
    })
    .where(eq(staffCharges.id, id))
    .returning();
  return row ?? null;
}
