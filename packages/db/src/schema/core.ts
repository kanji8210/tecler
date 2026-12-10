/** Platform core: shop settings, branches, events (outbox) and audit log. */
import { sql } from "drizzle-orm";
import { bigserial, boolean, index, jsonb, pgSchema, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { organization } from "./auth";

export const core = pgSchema("core");

export const orgSettings = core.table("org_settings", {
  orgId: text("org_id").primaryKey().references(() => organization.id, { onDelete: "cascade" }),
  kraPin: text("kra_pin"),
  vatRegistered: boolean("vat_registered").notNull().default(false),
  plan: text("plan").notNull().default("duka"),
  enabledModules: text("enabled_modules").array().notNull().default(sql`array['pos','inventory']::text[]`),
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
