import { defineModule } from "@tecler/platform";
import { z } from "zod";

export * from "./forecast";
export * from "./metrics";

export const analyticsModule = defineModule({
  id: "analytics",
  name: "TECLER Analytics",
  description: "Product performance, ABC/XYZ grades, dead stock, demand forecasts and reorder suggestions.",
  minPlan: "duka",
  requires: ["pos", "inventory"],
  // Product performance comes with every plan. Forecasts and reorder suggestions need Biashara (checked on the page).
  core: true,
  levels: {
    read: "See product performance (no costs)",
    user: "See product performance (no costs)",
    manager: "See margins and GMROI, set reorder rules",
    admin: "See margins and GMROI, set reorder rules",
  },
  defaults: { manager: "manager", supervisor: "read", stock_clerk: "read", accountant: "manager" },
  permissions: {
    "analytics.view": "read",
    "analytics.view_cost": "manager",
    "analytics.reorder": "manager",
  },
  nav: [
    { label: "Performance", href: "/app/analytics", icon: "ChartLine", minLevel: "read" },
    { label: "Reorder", href: "/app/analytics/reorder", icon: "ClipboardList", minLevel: "read" },
  ],
  subscribes: ["sale.completed", "sale.credit_note"],
});

export const reorderRuleInput = z.object({
  productId: z.string().uuid(),
  branchId: z.string().uuid(),
  minQty: z.coerce.number().nonnegative().optional().nullable(),
  maxQty: z.coerce.number().nonnegative().optional().nullable(),
  leadTimeDays: z.coerce.number().int().min(0).max(365).default(7),
  supplier: z.string().max(120).optional().nullable(),
}).refine((r) => r.minQty == null || r.maxQty == null || r.maxQty >= r.minQty, { message: "Max must be at least the min", path: ["maxQty"] });
export type ReorderRuleInput = z.infer<typeof reorderRuleInput>;
