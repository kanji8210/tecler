/** Platform core: shop settings, branches, events (outbox) and audit log. */
import { sql } from "drizzle-orm";
import { bigserial, boolean, date, index, integer, jsonb, numeric, pgSchema, primaryKey, text, timestamp, uniqueIndex, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";
import { organization, user } from "./auth";

export const core = pgSchema("core");

export const orgSettings = core.table("org_settings", {
  orgId: text("org_id").primaryKey().references(() => organization.id, { onDelete: "cascade" }),
  kraPin: text("kra_pin"),
  vatRegistered: boolean("vat_registered").notNull().default(false),
  plan: text("plan").notNull().default("duka"),
  enabledModules: text("enabled_modules").array().notNull().default(sql`array['pos','inventory']::text[]`),
  /** Registered business name printed on documents, if different from the shop name. */
  legalName: text("legal_name"),
  address: text("address"),
  phone: text("phone"),
  email: text("email"),
  /** Line printed at the bottom of receipts and invoices. */
  receiptFooter: text("receipt_footer"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const branches = core.table(
  "branches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** KRA eTIMS branch id, "00" for head office. */
    etimsBranchId: text("etims_branch_id").notNull().default("00"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("branches_org_idx").on(t.orgId)],
);

/** Transactional outbox: written in the same transaction as the change, processed by jobs. */
export const events = core.table(
  "events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    orgId: text("org_id").notNull(),
    type: text("type").notNull(),
    payload: jsonb("payload").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
  },
  (t) => [index("events_pending_idx").on(t.processedAt, t.id)],
);

export const auditLog = core.table(
  "audit_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    orgId: text("org_id").notNull(),
    userId: text("user_id"),
    action: text("action").notNull(),
    entity: text("entity").notNull(),
    entityId: text("entity_id"),
    data: jsonb("data"),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("audit_org_idx").on(t.orgId, t.at)],
);

/**
 * What TECLER's platform admins did (suspend a shop, send a link again...). Not per shop, so it has
 * no row-level security and the shop role cannot read it: only the admin pages, on the owner connection.
 */
export const platformAudit = core.table(
  "platform_audit",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    adminUserId: text("admin_user_id"),
    adminEmail: text("admin_email").notNull(),
    action: text("action").notNull(),
    orgId: text("org_id"),
    targetUserId: text("target_user_id"),
    data: jsonb("data"),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("platform_audit_at_idx").on(t.at), index("platform_audit_org_idx").on(t.orgId, t.at)],
);

/** Discount codes for TECLER itself, made by platform admins. Takes off a percentage or an amount in KSh, never both. */
export const coupons = core.table("coupons", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** Stored in capitals. */
  code: text("code").notNull().unique(),
  percentOff: integer("percent_off"),
  amountOff: integer("amount_off"),
  /** How many months a shop keeps the discount. Empty means for as long as it stays. */
  months: integer("months"),
  /** After this, no new shop can use the code. Shops already on it keep their discount. */
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  maxShops: integer("max_shops"),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Which shop used which code. A shop can use each code once. */
export const couponRedemptions = core.table(
  "coupon_redemptions",
  {
    orgId: text("org_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
    couponId: uuid("coupon_id").notNull().references(() => coupons.id),
    redeemedAt: timestamp("redeemed_at", { withTimezone: true }).notNull().defaultNow(),
    /** Months that start before this get the discount. Empty means always. */
    endsAt: timestamp("ends_at", { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.couponId] })],
);

/** Copies of a shop's records, kept in separate storage (see apps/web/lib/backups.ts). A row without a path is a copy that failed. */
export const backups = core.table(
  "backups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
    path: text("path"),
    bytes: integer("bytes"),
    rows: integer("rows"),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("backups_org_created_idx").on(t.orgId, t.createdAt)],
);

/** Departments, like Odoo's: a tree (Sales floor > Tills), each with an optional manager. */
export const departments = core.table(
  "departments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    parentId: uuid("parent_id").references((): AnyPgColumn => departments.id, { onDelete: "set null" }),
    managerUserId: text("manager_user_id").references(() => user.id, { onDelete: "set null" }),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("departments_org_idx").on(t.orgId)],
);

/**
 * A person's working profile in one shop (the login itself is Better Auth's user + member).
 * Limits left empty use the role's defaults.
 */
export const staff = core.table(
  "staff",
  {
    orgId: text("org_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    departmentId: uuid("department_id").references(() => departments.id, { onDelete: "set null" }),
    jobTitle: text("job_title"),
    phone: text("phone"),
    /** scrypt hash of the 4 to 6 digit till PIN. */
    pinHash: text("pin_hash"),
    allBranches: boolean("all_branches").notNull().default(false),
    discountMaxPct: numeric("discount_max_pct", { precision: 5, scale: 2 }),
    refundMax: numeric("refund_max", { precision: 14, scale: 2 }),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.userId] })],
);

/** Branches a person works in (ignored when staff.all_branches is true). */
export const staffBranches = core.table(
  "staff_branches",
  {
    orgId: text("org_id").notNull(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    branchId: uuid("branch_id").notNull().references(() => branches.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.userId, t.branchId] })],
);

/** Per-module access overrides, like Odoo's access rights tab. Missing rows use the role default. */
export const staffAccess = core.table(
  "staff_access",
  {
    orgId: text("org_id").notNull(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    moduleId: text("module_id").notNull(),
    level: text("level").notNull(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.userId, t.moduleId] })],
);

/**
 * A shop's connection to an outside service (M-Pesa, Pesapal, eTIMS, SMS).
 * `config` holds non-secret settings; `secrets` is AES-256-GCM ciphertext, never plain keys.
 */
export const integrations = core.table(
  "integrations",
  {
    orgId: text("org_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    enabled: boolean("enabled").notNull().default(false),
    config: jsonb("config").$type<Record<string, string>>().notNull().default({}),
    secrets: text("secrets"),
    lastTestOk: boolean("last_test_ok"),
    lastTestMessage: text("last_test_message"),
    lastTestedAt: timestamp("last_tested_at", { withTimezone: true }),
    updatedBy: text("updated_by"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.provider] })],
);

/** Gapless running numbers per shop and document type (PO-00001, GRN-00001, ...). */
export const documentCounters = core.table(
  "document_counters",
  {
    orgId: text("org_id").notNull(),
    docType: text("doc_type").notNull(),
    nextNo: integer("next_no").notNull().default(1),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.docType] })],
);

/** Registered customers: for invoices, delivery notes and (later) the credit book. */
export const customers = core.table(
  "customers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    phone: text("phone"),
    email: text("email"),
    kraPin: text("kra_pin"),
    address: text("address"),
    creditLimit: numeric("credit_limit", { precision: 14, scale: 2 }),
    /** Days the customer has to pay an invoice. */
    paymentTermsDays: integer("payment_terms_days").notNull().default(30),
    active: boolean("active").notNull().default(true),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("customers_org_idx").on(t.orgId), uniqueIndex("customers_org_phone_uq").on(t.orgId, t.phone)],
);

/**
 * Money a staff member owes the shop for a loss (a breakage they caused, a till shortage).
 * Kenyan law (Employment Act s.19) only allows a wage deduction for loss caused by wilful
 * default after the person has had a chance to explain, so a charge starts "open" with room
 * for their response and is only "deducted" once someone settles it.
 */
export const staffCharges = core.table(
  "staff_charges",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id").notNull(),
    userId: text("user_id").notNull().references(() => user.id),
    branchId: uuid("branch_id").references(() => branches.id),
    /** The stock adjustment that caused it, if any. */
    adjustmentId: uuid("adjustment_id"),
    amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
    reason: text("reason").notNull(),
    staffResponse: text("staff_response"),
    status: text("status").notNull().default("open"), // open, deducted, paid, waived
    settledBy: text("settled_by"),
    settledAt: timestamp("settled_at", { withTimezone: true }),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("staff_charges_org_user_idx").on(t.orgId, t.userId)],
);

/** Money a customer paid towards what they owe. Allocated to invoices; the rest stays on account. */
export const customerPayments = core.table(
  "customer_payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id").notNull().references(() => customers.id),
    number: text("number").notNull(),
    receivedOn: date("received_on", { mode: "string" }).notNull(),
    method: text("method").notNull(), // cash, mpesa, bank, cheque, card
    /** M-Pesa code, bank reference or cheque number. */
    reference: text("reference"),
    amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
    status: text("status").notNull().default("posted"), // posted, void
    note: text("note"),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("cpay_org_received_idx").on(t.orgId, t.receivedOn), uniqueIndex("cpay_org_number_uq").on(t.orgId, t.number)],
);

export const customerPaymentAllocations = core.table(
  "customer_payment_allocations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id").notNull(),
    paymentId: uuid("payment_id").notNull().references(() => customerPayments.id, { onDelete: "cascade" }),
    /** The invoice (a sale with an amount on account) this money settles. */
    saleId: uuid("sale_id").notNull(),
    amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
  },
  (t) => [index("cpay_alloc_payment_idx").on(t.paymentId), index("cpay_alloc_sale_idx").on(t.saleId)],
);

/**
 * Tills and other devices that sell offline. A device makes its own id the first
 * time it opens the till; registering it ties it to a shop and branch. Every sync
 * updates when it was last seen and how many sales it still holds, so the owner
 * can see a till that has stopped syncing. A revoked device can't push or pull.
 */
export const devices = core.table(
  "devices",
  {
    orgId: text("org_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
    /** UUID made on the device and kept in its local database. */
    id: text("id").notNull(),
    name: text("name").notNull(),
    branchId: uuid("branch_id").notNull().references(() => branches.id),
    /** "android", "ios", "windows", "mac", "linux" or "other". */
    platform: text("platform"),
    /** Running as an installed app rather than a browser tab. */
    installed: boolean("installed").notNull().default(false),
    appVersion: text("app_version"),
    registeredBy: text("registered_by"),
    registeredAt: timestamp("registered_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    lastSeenBy: text("last_seen_by"),
    /** Last time the device pushed or pulled successfully. */
    lastSyncAt: timestamp("last_sync_at", { withTimezone: true }),
    /** Sales waiting on the device at its last check-in. */
    pendingSales: integer("pending_sales").notNull().default(0),
    /** Sales the server turned down that are still on the device. */
    failedSales: integer("failed_sales").notNull().default(0),
    /** Oldest sale still waiting on the device, so a stuck till stands out. */
    oldestPendingAt: timestamp("oldest_pending_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedBy: text("revoked_by"),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.id] }), index("devices_org_seen_idx").on(t.orgId, t.lastSeenAt)],
);
