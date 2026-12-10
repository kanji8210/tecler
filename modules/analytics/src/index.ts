import { defineModule, PLAN_ORDER, type Plan } from "@tecler/platform";
import { z } from "zod";

export * from "./forecast";
export * from "./metrics";

export const analyticsModule = defineModule({
  id: "analytics",
  name: "TECLER Analytics",
  description: "Per-product performance, demand forecasts and reorder suggestions.",
  minPlan: "duka",
  core: true,
  requires: ["inventory", "pos"],
  levels: {
    read: "See product performance and forecasts (no costs)",
    user: "Refresh forecasts and download the reorder list",
    manager: "Set reorder rules, see margins, GMROI and stock value",
    admin: "Analytics settings",
  },
  defaults: { manager: "manager", supervisor: "read", stock_clerk: "user", accountant: "manager" },
  permissions: {
    "analytics.view": "read",
    "analytics.refresh": "user",
    "analytics.export": "user",
    "analytics.view_cost": "manager",
    "analytics.rules": "manager",
  },
  nav: [
    { label: "Performance", href: "/app/analytics", icon: "ChartColumn", minLevel: "read" },
    { label: "Reorder", href: "/app/analytics/reorder", icon: "ShoppingBasket", minLevel: "read" },
  ],
  subscribes: ["sale.completed", "sale.credit_note"],
});

/**
 * Which plan unlocks each analytics feature. Everything is open on every plan for now;
 * set forecasts and reorder to "biashara" to make them a Biashara feature again.
 */
export const ANALYTICS_FEATURES = {
  performance: "duka",
  forecasts: "duka",
  reorder: "duka",
} as const satisfies Record<string, Plan>;

export function hasFeature(plan: Plan, feature: keyof typeof ANALYTICS_FEATURES): boolean {
  return PLAN_ORDER.indexOf(plan) >= PLAN_ORDER.indexOf(ANALYTICS_FEATURES[feature]);
}

const optionalQty = z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().nonnegative().nullable());

export const reorderRuleInput = z
  .object({
    productId: z.string().uuid(),
    branchId: z.string().uuid(),
    minQty: optionalQty,
    maxQty: optionalQty,
    leadTimeDays: z.coerce.number().int().min(0).max(180).default(3),
    coverDays: z.coerce.number().int().min(1).max(365).default(14),
    supplier: z.preprocess((v) => (v === "" ? null : v), z.string().max(120).nullable().optional()),
  })
  .refine((r) => r.minQty == null || r.maxQty == null || r.maxQty >= r.minQty, {
    message: "Maximum must be at least the minimum",
    path: ["maxQty"],
  });
export type ReorderRuleInput = z.infer<typeof reorderRuleInput>;
