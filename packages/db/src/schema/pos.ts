/** POS module: sales, lines, payments and gapless eTIMS invoice counters. */
import { sql } from "drizzle-orm";
import { boolean, char, date, index, integer, jsonb, numeric, pgSchema, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { branches, customers } from "./core";
import { products, sections } from "./inventory";

export const pos = pgSchema("pos");

export const saleStatus = pos.enum("sale_status", ["completed", "credit_note", "void_draft"]);
export const etimsStatus = pos.enum("etims_status", ["pending", "signed", "rejected", "not_required"]);

export const sales = pos.table(
  "sales",
  {
    /** Generated on the till, so offline sales never clash. */
    id: uuid("id").primaryKey(),
    orgId: text("org_id").notNull(),
    branchId: uuid("branch_id").notNull().references(() => branches.id),
    deviceId: text("device_id").notNull(),
    cashierId: text("cashier_id"),
    status: saleStatus("status").notNull().default("completed"),
    originalSaleId: uuid("original_sale_id"),
    buyerPin: text("buyer_pin"),
    buyerName: text("buyer_name"),
    totalTaxable: numeric("total_taxable", { precision: 14, scale: 2 }).notNull(),
    totalTax: numeric("total_tax", { precision: 14, scale: 2 }).notNull(),
    total: numeric("total", { precision: 14, scale: 2 }).notNull(),
    soldAt: timestamp("sold_at", { withTimezone: true }).notNull(),
    syncedAt: timestamp("synced_at", { withTimezone: true }).notNull().defaultNow(),
    etimsStatus: etimsStatus("etims_status").notNull().default("pending"),
    etimsInvoiceNo: integer("etims_invoice_no"),
    etimsReceipt: jsonb("etims_receipt"),
    /** The customer whose account this sale is on (invoices on credit). */
    customerId: uuid("customer_id").references(() => customers.id),
    /** When an amount left on the customer's account is due. */
    dueDate: date("due_date", { mode: "string" }),
    /** Part of the total put on the customer's account rather than paid at once. On a credit note: how much it took off the account. */
    onAccount: numeric("on_account", { precision: 14, scale: 2 }).notNull().default("0"),
    /** How much of `on_account` has since been paid, or taken off by credit notes. */
    paidOnAccount: numeric("paid_on_account", { precision: 14, scale: 2 }).notNull().default("0"),
    /** When the original of the signed tax invoice or credit note was printed. Only one original is allowed; later prints say "Copy". */
    originalPrintedAt: timestamp("original_printed_at", { withTimezone: true }),
  },
  (t) => [
    index("sales_org_sold_idx").on(t.orgId, t.soldAt),
    index("sales_customer_due_idx").on(t.customerId, t.dueDate),
    index("sales_org_cashier_sold_idx").on(t.orgId, t.cashierId, t.soldAt),
    index("sales_etims_pending_idx").on(t.etimsStatus, t.orgId),
  ],
);

export const saleLines = pos.table(
  "sale_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id").notNull(),
    saleId: uuid("sale_id").notNull().references(() => sales.id, { onDelete: "cascade" }),
    lineNo: integer("line_no").notNull(),
    productId: uuid("product_id").references(() => products.id),
    /** The product's section when it was sold, so moving a product later keeps old reports as they were. */
    sectionId: uuid("section_id").references(() => sections.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    itemCode: text("item_code"),
    classCode: text("class_code"),
    taxType: char("tax_type", { length: 1 }).notNull(),
    unitPrice: numeric("unit_price", { precision: 14, scale: 2 }).notNull(),
    quantity: numeric("quantity", { precision: 14, scale: 3 }).notNull(),
    discount: numeric("discount", { precision: 14, scale: 2 }).notNull().default("0"),
    taxable: numeric("taxable", { precision: 14, scale: 2 }).notNull(),
    tax: numeric("tax", { precision: 14, scale: 2 }).notNull(),
    total: numeric("total", { precision: 14, scale: 2 }).notNull(),
  },
  (t) => [index("sale_lines_sale_idx").on(t.saleId)],
);

export const payments = pos.table(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id").notNull(),
    saleId: uuid("sale_id").notNull().references(() => sales.id, { onDelete: "cascade" }),
    method: text("method").notNull(), // cash, mpesa, card, credit
    amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
    providerRef: text("provider_ref"),
    status: text("status").notNull().default("succeeded"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("payments_sale_idx").on(t.saleId)],
);

/** One row per branch; locked FOR UPDATE when signing so eTIMS numbers have no gaps. */
export const invoiceCounters = pos.table(
  "invoice_counters",
  {
    orgId: text("org_id").notNull(),
    branchId: uuid("branch_id").notNull().references(() => branches.id),
    nextNo: integer("next_no").notNull().default(1),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.branchId] })],
);

/**
 * A payment started from the till that the customer completes elsewhere: an M-Pesa prompt on
 * their phone, or a Pesapal payment page. The till waits for it to succeed before closing the sale.
 */
export const paymentRequests = pos.table(
  "payment_requests",
  {
    /** Generated on the till. */
    id: uuid("id").primaryKey(),
    orgId: text("org_id").notNull(),
    branchId: uuid("branch_id").notNull().references(() => branches.id),
    provider: text("provider").notNull(), // mpesa_daraja, pesapal
    method: text("method").notNull(), // mpesa, card
    amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
    phone: text("phone"),
    status: text("status").notNull().default("pending"), // pending, succeeded, failed, cancelled
    /** CheckoutRequestID (M-Pesa) or OrderTrackingId (Pesapal). */
    providerRef: text("provider_ref"),
    /** M-Pesa receipt or card confirmation code. */
    receipt: text("receipt"),
    message: text("message"),
    redirectUrl: text("redirect_url"),
    saleId: uuid("sale_id"),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("payment_requests_ref_idx").on(t.providerRef), index("payment_requests_org_created_idx").on(t.orgId, t.createdAt)],
);

/**
 * A cashier's shift at a till: opened with a cash float, closed with the cash counted.
 * Sales belong to a shift by cashier, branch and time, so sales made offline still count.
 * Totals are kept as they were when the shift closed (the Z-report).
 */
export const shifts = pos.table(
  "shifts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id").notNull(),
    branchId: uuid("branch_id").notNull().references(() => branches.id),
    cashierId: text("cashier_id").notNull(),
    deviceId: text("device_id"),
    number: text("number").notNull(),
    status: text("status").notNull().default("open"), // open, closed
    openedAt: timestamp("opened_at", { withTimezone: true }).notNull().defaultNow(),
    openingFloat: numeric("opening_float", { precision: 14, scale: 2 }).notNull().default("0"),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    closedBy: text("closed_by"),
    salesCount: integer("sales_count"),
    refundsCount: integer("refunds_count"),
    salesTotal: numeric("sales_total", { precision: 14, scale: 2 }),
    refundsTotal: numeric("refunds_total", { precision: 14, scale: 2 }),
    /** Net takings by method when the shift closed: { cash, mpesa, card, credit }. */
    byMethod: jsonb("by_method").$type<Record<string, number>>(),
    expectedCash: numeric("expected_cash", { precision: 14, scale: 2 }),
    countedCash: numeric("counted_cash", { precision: 14, scale: 2 }),
    /** Counted less expected: negative is a shortage. */
    cashVariance: numeric("cash_variance", { precision: 14, scale: 2 }),
    note: text("note"),
  },
  (t) => [
    index("shifts_org_opened_idx").on(t.orgId, t.openedAt),
    uniqueIndex("shifts_org_number_uq").on(t.orgId, t.number),
    uniqueIndex("shifts_one_open_uq").on(t.orgId, t.cashierId, t.branchId).where(sql`status = 'open'`),
  ],
);

/**
 * Goods from a sale on their way to the customer. The sale already took them out of stock,
 * so a delivery note never moves stock itself. One sale can go out on several notes.
 */
export const deliveryNotes = pos.table(
  "delivery_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id").notNull(),
    branchId: uuid("branch_id").notNull().references(() => branches.id),
    saleId: uuid("sale_id").notNull().references(() => sales.id),
    number: text("number").notNull(),
    status: text("status").notNull().default("preparing"), // preparing, on_the_way, delivered, differences, not_delivered
    deliverTo: text("deliver_to").notNull(),
    address: text("address").notNull(),
    phone: text("phone"),
    deliverOn: date("deliver_on", { mode: "string" }).notNull(),
    driver: text("driver"),
    vehicle: text("vehicle"),
    note: text("note"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    closedBy: text("closed_by"),
    /** Who took the goods at the door. */
    receivedBy: text("received_by_name"),
    /** What was different, or why it wasn't delivered. */
    outcomeNote: text("outcome_note"),
    /** Someone said the rest of this sale won't be sent, so it stops showing as still to send. */
    restClosed: boolean("rest_closed").notNull().default(false),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("delivery_notes_org_number_uq").on(t.orgId, t.number),
    index("delivery_notes_org_status_idx").on(t.orgId, t.status, t.deliverOn),
    index("delivery_notes_sale_idx").on(t.saleId),
  ],
);

export const deliveryNoteLines = pos.table(
  "delivery_note_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id").notNull(),
    noteId: uuid("note_id").notNull().references(() => deliveryNotes.id, { onDelete: "cascade" }),
    /** The line of the sale these goods are from. */
    lineNo: integer("line_no").notNull(),
    name: text("name").notNull(),
    unit: text("unit"),
    quantity: numeric("quantity", { precision: 14, scale: 3 }).notNull(),
    /** What the customer kept, filled in when the note is closed. */
    accepted: numeric("accepted", { precision: 14, scale: 3 }),
  },
  (t) => [uniqueIndex("delivery_note_lines_note_line_uq").on(t.noteId, t.lineNo)],
);

/** The customer's signature, or a photo of the signed paper, as a small data URL. At most one of each per note. */
export const deliveryProofs = pos.table(
  "delivery_proofs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id").notNull(),
    noteId: uuid("note_id").notNull().references(() => deliveryNotes.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(), // signature, photo
    image: text("image").notNull(),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("delivery_proofs_note_kind_uq").on(t.noteId, t.kind)],
);
