/** Inventory module: products and an append-only stock ledger. */
import { boolean, char, doublePrecision, index, integer, jsonb, numeric, pgSchema, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { branches } from "./core";

export const inventory = pgSchema("inventory");

export const movementKind = inventory.enum("movement_kind", [
  "opening",
  "receipt",
  "sale",
  "return",
  "transfer_in",
  "transfer_out",
  "adjustment",
  "stock_take",
  "disposal",
  "supplier_return",
]);

/**
 * Product sections the shop defines itself, such as Fresh produce, Groceries or
 * Household cleaning. Used to filter and group sales and stock.
 */
export const sections = inventory.table(
  "sections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id").notNull(),
    name: text("name").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("sections_org_name_uq").on(t.orgId, t.name)],
);

export const products = inventory.table(
  "products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id").notNull(),
    name: text("name").notNull(),
    barcode: text("barcode"),
    /** KRA eTIMS item code (itemCd), assigned when registered with KRA. */
    itemCode: text("item_code"),
    /** KRA item classification code (itemClsCd). */
    classCode: text("class_code"),
    /** eTIMS tax type A to E. */
    taxType: char("tax_type", { length: 1 }).notNull().default("B"),
    unit: text("unit").notNull().default("pc"),
    /** VAT-inclusive selling price in KES. */
    unitPrice: numeric("unit_price", { precision: 14, scale: 2 }).notNull(),
    costPrice: numeric("cost_price", { precision: 14, scale: 2 }),
    reorderLevel: numeric("reorder_level", { precision: 14, scale: 3 }),
    sectionId: uuid("section_id").references(() => sections.id, { onDelete: "set null" }),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("products_org_idx").on(t.orgId),
    uniqueIndex("products_org_barcode_uq").on(t.orgId, t.barcode),
  ],
);

export const stockMovements = inventory.table(
  "stock_movements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id").notNull(),
    branchId: uuid("branch_id").notNull().references(() => branches.id),
    productId: uuid("product_id").notNull().references(() => products.id),
    kind: movementKind("kind").notNull(),
    /** Positive adds stock, negative removes it. */
    quantity: numeric("quantity", { precision: 14, scale: 3 }).notNull(),
    unitCost: numeric("unit_cost", { precision: 14, scale: 2 }),
    referenceType: text("reference_type"),
    referenceId: text("reference_id"),
    note: text("note"),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("stock_mv_org_product_idx").on(t.orgId, t.branchId, t.productId),
    index("stock_mv_reference_idx").on(t.referenceType, t.referenceId),
  ],
);

/** Odoo-style min/max reorder rule per product and branch. Blank min/max = use the forecast. */
export const reorderRules = inventory.table(
  "reorder_rules",
  {
    orgId: text("org_id").notNull(),
    branchId: uuid("branch_id").notNull().references(() => branches.id),
    productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
    minQty: numeric("min_qty", { precision: 14, scale: 3 }),
    maxQty: numeric("max_qty", { precision: 14, scale: 3 }),
    leadTimeDays: integer("lead_time_days").notNull().default(3),
    /** Days of sales one order should cover. */
    coverDays: integer("cover_days").notNull().default(14),
    supplier: text("supplier"),
    updatedBy: text("updated_by"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.branchId, t.productId] })],
);

/** Latest demand forecast per product and branch, rebuilt nightly. */
export const demandForecasts = inventory.table(
  "demand_forecasts",
  {
    orgId: text("org_id").notNull(),
    branchId: uuid("branch_id").notNull().references(() => branches.id),
    productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
    model: text("model").notNull(),
    demandClass: text("demand_class").notNull(),
    /** Expected units per day, starting tomorrow. */
    daily: jsonb("daily").$type<number[]>().notNull(),
    mae: doublePrecision("mae").notNull(),
    rmse: doublePrecision("rmse").notNull(),
    relativeMae: doublePrecision("relative_mae"),
    historyDays: integer("history_days").notNull(),
    computedAt: timestamp("computed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.branchId, t.productId] })],
);
