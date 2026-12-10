/**
 * TECLER access model, inspired by Odoo's "access rights per app".
 *
 * - Every module (app) has access levels: none < read < user < manager < admin.
 * - A role is a preset: a default level per module plus till limits.
 * - The owner can override any user's level per module, so a cashier can also
 *   be given stock rights without inventing a new role.
 * - Branch scope (which branches a user works in) is stored with the user.
 */

export type Role = "owner" | "manager" | "supervisor" | "cashier" | "stock_clerk" | "accountant";
export type AccessLevel = "none" | "read" | "user" | "manager" | "admin";

export const ROLES: Role[] = ["owner", "manager", "supervisor", "cashier", "stock_clerk", "accountant"];
export const ACCESS_LEVELS: AccessLevel[] = ["none", "read", "user", "manager", "admin"];

const RANK: Record<AccessLevel, number> = { none: 0, read: 1, user: 2, manager: 3, admin: 4 };

export function atLeast(level: AccessLevel | undefined, required: AccessLevel): boolean {
  return RANK[level ?? "none"] >= RANK[required];
}

export function maxLevel(a: AccessLevel, b: AccessLevel): AccessLevel {
  return RANK[a] >= RANK[b] ? a : b;
}

export interface TillLimits {
  /** Largest discount, in percent of the line, allowed without approval. */
  discountMaxPct: number;
  /** Largest refund in KES allowed without approval. */
  refundMax: number;
}

export interface RolePreset {
  label: string;
  description: string;
  limits: TillLimits;
  /** Sees every branch, regardless of branch assignment. */
  allBranches: boolean;
}

export const ROLE_PRESETS: Record<Role, RolePreset> = {
  owner: {
    label: "Owner",
    description: "Full control: KRA/eTIMS, billing, payment keys, staff and every branch. A shop can have several owners.",
    limits: { discountMaxPct: 100, refundMax: Number.MAX_SAFE_INTEGER },
    allBranches: true,
  },
  manager: {
    label: "Manager",
    description: "Runs one or more branches: staff, prices, stock, reports and approvals.",
    limits: { discountMaxPct: 50, refundMax: 50_000 },
    allBranches: false,
  },
  supervisor: {
    label: "Supervisor",
    description: "Floor lead: approves voids, refunds and big discounts, opens and closes shifts.",
    limits: { discountMaxPct: 20, refundMax: 10_000 },
    allBranches: false,
  },
  cashier: {
    label: "Cashier",
    description: "Sells and takes payments, small discounts within a limit.",
    limits: { discountMaxPct: 5, refundMax: 0 },
    allBranches: false,
  },
  stock_clerk: {
    label: "Stock clerk",
    description: "Receives deliveries, stock takes and transfers. No selling.",
    limits: { discountMaxPct: 0, refundMax: 0 },
    allBranches: false,
  },
  accountant: {
    label: "Accountant",
    description: "Read-only sales, tax, eTIMS invoices and exports across all branches. No till.",
    limits: { discountMaxPct: 0, refundMax: 0 },
    allBranches: true,
  },
};

/** What a signed-in user is allowed to do in their shop. */
export interface AccessContext {
  role: Role;
  /** Per-module overrides set by the owner. Missing modules use the role default. */
  overrides?: Record<string, AccessLevel>;
}
