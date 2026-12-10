/**
 * Analytics module: daily sales facts per product, forecasts and reorder rules.
 * Every table carries org_id and is shop-isolated by row-level security (migration 0007).
 */
import { date, index, integer, numeric, pgSchema, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { branches } from "./core";
import { products } from "./inventory";

export const analytics = pgSchema("analytics");

/** One row per product, branch and Nairobi calendar day with any sales. Rebuilt from pos.sale_lines. */
export const productDays = analytics.table(
  "product_day",
  {
    orgId: text("org_id").notNull(),
    branchId: uuid("branch_id").notNull().references(() => branches.id),
    productId: uuid("product_id").notNull().references(() => products.id),
    day: date("day").notNull(),
    /** Units sold, net of credit notes. */
    units: numeric("units", { precision: 14, scale: 3 }).notNull(),
    /** VAT-inclusive revenue in KES, net of credit notes. */
    revenue: numeric("revenue", { precision: 14, scale: 2 }).notNull(),
    /** Units × the product's cost price at the time of the refresh. */
    cost: numeric("cost", { precision: 14, scale: 2 }),
    receipts: integer("receipts").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.branchId, t.productId, t.day] }), index("product_day_org_day_idx").on(t.orgId, t.day)],
);

/** Forecast demand per product, branch and future day, written by the forecaster. */
export const forecasts = analytics.table(
  "forecast",
  {
    orgId: text("org_id").notNull(),
    branchId: uuid("branch_id").notNull().references(() => branches.id),
    productId: uuid("product_id").notNull().references(() => products.id),
    day: date("day").notNull(),
    low: numeric("low", { precision: 14, scale: 3 }).notNull(),
    mid: numeric("mid", { precision: 14, scale: 3 }).notNull(),
    high: numeric("high", { precision: 14, scale: 3 }).notNull(),
    /** Model that won the backtest, e.g. "ets", "tsb", "seasonal_naive". */
    model: text("model").notNull(),
    /** Backtest mean absolute error, units per day. */
    error: numeric("error", { precision: 14, scale: 3 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.branchId, t.productId, t.day] })],
);

/** Odoo-style min/max reorder rule per product and branch. */
export const reorderRules = analytics.table(
  "reorder_rules",
  {
    orgId: text("org_id").notNull(),
    branchId: uuid("branch_id").notNull().references(() => branches.id),
    productId: uuid("product_id").notNull().references(() => products.id),
    minQty: numeric("min_qty", { precision: 14, scale: 3 }),
    maxQty: numeric("max_qty", { precision: 14, scale: 3 }),
    leadTimeDays: integer("lead_time_days").notNull().default(7),
    supplier: text("supplier"),
    updatedBy: text("updated_by"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.branchId, t.productId] })],
);
