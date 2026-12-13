/**
 * Suppliers, purchase orders, goods received, returns to suppliers and stock adjustments.
 * They live in the `inventory` schema so existing database grants already cover them.
 * Every one of these documents changes stock only through inventory.stock_movements.
 */
import { index, numeric, text, timestamp, uuid, boolean, integer, uniqueIndex } from "drizzle-orm/pg-core";
import { branches } from "./core";
import { inventory, products } from "./inventory";

export const suppliers = inventory.table(
  "suppliers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id").notNull(),
    name: text("name").notNull(),
    contactName: text("contact_name"),
    phone: text("phone"),
    email: text("email"),
    kraPin: text("kra_pin"),
    address: text("address"),
    /** Days the shop has to pay after delivery. 0 = cash on delivery. */
    paymentTermsDays: integer("payment_terms_days").notNull().default(0),
    active: boolean("active").notNull().default(true),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("suppliers_org_idx").on(t.orgId), uniqueIndex("suppliers_org_name_uq").on(t.orgId, t.name)],
);

export const poStatus = inventory.enum("po_status", ["draft", "sent", "partly_received", "received", "cancelled"]);

export const purchaseOrders = inventory.table(
  "purchase_orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id").notNull(),
    branchId: uuid("branch_id").notNull().references(() => branches.id),
    supplierId: uuid("supplier_id").notNull().references(() => suppliers.id),
    number: text("number").notNull(),
    status: poStatus("status").notNull().default("draft"),
    expectedAt: timestamp("expected_at", { withTimezone: true }),
    note: text("note"),
    total: numeric("total", { precision: 14, scale: 2 }).notNull(),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("po_org_created_idx").on(t.orgId, t.createdAt), uniqueIndex("po_org_number_uq").on(t.orgId, t.number)],
);

export const purchaseOrderLines = inventory.table(
  "purchase_order_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id").notNull(),
    poId: uuid("po_id").notNull().references(() => purchaseOrders.id, { onDelete: "cascade" }),
    productId: uuid("product_id").notNull().references(() => products.id),
    quantity: numeric("quantity", { precision: 14, scale: 3 }).notNull(),
    unitCost: numeric("unit_cost", { precision: 14, scale: 2 }).notNull(),
    receivedQty: numeric("received_qty", { precision: 14, scale: 3 }).notNull().default("0"),
  },
  (t) => [index("po_lines_po_idx").on(t.poId)],
);

/** A delivery booked into stock (GRN), with or without a purchase order. */
export const goodsReceipts = inventory.table(
  "goods_receipts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id").notNull(),
    branchId: uuid("branch_id").notNull().references(() => branches.id),
    supplierId: uuid("supplier_id").notNull().references(() => suppliers.id),
    poId: uuid("po_id").references(() => purchaseOrders.id),
    number: text("number").notNull(),
    supplierInvoiceNo: text("supplier_invoice_no"),
    deliveryNoteNo: text("delivery_note_no"),
    total: numeric("total", { precision: 14, scale: 2 }).notNull(),
    note: text("note"),
    receivedBy: text("received_by"),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("grn_org_received_idx").on(t.orgId, t.receivedAt), uniqueIndex("grn_org_number_uq").on(t.orgId, t.number)],
);

export const goodsReceiptLines = inventory.table(
  "goods_receipt_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id").notNull(),
    receiptId: uuid("receipt_id").notNull().references(() => goodsReceipts.id, { onDelete: "cascade" }),
    productId: uuid("product_id").notNull().references(() => products.id),
    quantity: numeric("quantity", { precision: 14, scale: 3 }).notNull(),
    unitCost: numeric("unit_cost", { precision: 14, scale: 2 }).notNull(),
    batchNo: text("batch_no"),
    expiresOn: text("expires_on"),
  },
  (t) => [index("grn_lines_receipt_idx").on(t.receiptId)],
);

/** Goods sent back to a supplier (damaged, expired, wrong item). Printed as a debit note. */
export const supplierReturns = inventory.table(
  "supplier_returns",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id").notNull(),
    branchId: uuid("branch_id").notNull().references(() => branches.id),
    supplierId: uuid("supplier_id").notNull().references(() => suppliers.id),
    receiptId: uuid("receipt_id").references(() => goodsReceipts.id),
    number: text("number").notNull(),
    reason: text("reason").notNull(),
    /** awaiting_credit until the supplier sends a credit note or replaces the goods. */
    status: text("status").notNull().default("awaiting_credit"), // awaiting_credit, credited, replaced
    supplierCreditRef: text("supplier_credit_ref"),
    total: numeric("total", { precision: 14, scale: 2 }).notNull(),
    note: text("note"),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("rts_org_created_idx").on(t.orgId, t.createdAt), uniqueIndex("rts_org_number_uq").on(t.orgId, t.number)],
);

export const supplierReturnLines = inventory.table(
  "supplier_return_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id").notNull(),
    returnId: uuid("return_id").notNull().references(() => supplierReturns.id, { onDelete: "cascade" }),
    productId: uuid("product_id").notNull().references(() => products.id),
    quantity: numeric("quantity", { precision: 14, scale: 3 }).notNull(),
    unitCost: numeric("unit_cost", { precision: 14, scale: 2 }).notNull(),
  },
  (t) => [index("rts_lines_return_idx").on(t.returnId)],
);

export const adjustmentReason = inventory.enum("adjustment_reason", [
  "spoilage",
  "breakage",
  "expired",
  "theft",
  "damaged",
  "own_use",
  "found",
  "count_correction",
]);

/** Stock written off or found, with a reason. Breakages can be charged to a staff member. */
export const stockAdjustments = inventory.table(
  "stock_adjustments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id").notNull(),
    branchId: uuid("branch_id").notNull().references(() => branches.id),
    number: text("number").notNull(),
    reason: adjustmentReason("reason").notNull(),
    note: text("note"),
    /** Value at cost; negative for losses. */
    totalCost: numeric("total_cost", { precision: 14, scale: 2 }).notNull(),
    /** Staff member held responsible, if any. */
    responsibleUserId: text("responsible_user_id"),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("adj_org_created_idx").on(t.orgId, t.createdAt), uniqueIndex("adj_org_number_uq").on(t.orgId, t.number)],
);

export const stockAdjustmentLines = inventory.table(
  "stock_adjustment_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id").notNull(),
    adjustmentId: uuid("adjustment_id").notNull().references(() => stockAdjustments.id, { onDelete: "cascade" }),
    productId: uuid("product_id").notNull().references(() => products.id),
    /** Signed: negative removes stock. */
    quantity: numeric("quantity", { precision: 14, scale: 3 }).notNull(),
    unitCost: numeric("unit_cost", { precision: 14, scale: 2 }).notNull(),
  },
  (t) => [index("adj_lines_adj_idx").on(t.adjustmentId)],
);
