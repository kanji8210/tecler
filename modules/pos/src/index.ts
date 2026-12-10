import { defineModule } from "@tecler/platform";
import { z } from "zod";

export const posModule = defineModule({
  id: "pos",
  name: "TECLER POS",
  description: "Offline-first till, receipts, payments and KRA eTIMS invoicing.",
  minPlan: "duka",
  requires: ["inventory"],
  permissions: {
    "pos.sell": ["owner", "admin", "manager", "cashier"],
    "pos.discount": ["owner", "admin", "manager"],
    "pos.refund": ["owner", "admin", "manager"],
    "pos.reports": ["owner", "admin", "manager"],
  },
  nav: [
    { label: "Till", href: "/till", icon: "ShoppingCart" },
    { label: "Sales", href: "/app/sales", icon: "Receipt", roles: ["owner", "admin", "manager"] },
  ],
  publishes: ["sale.completed", "sale.credit_note"],
});

const line = z.object({
  productId: z.string().uuid().optional().nullable(),
  itemCode: z.string().default(""),
  classCode: z.string().default(""),
  name: z.string().min(1),
  barcode: z.string().optional(),
  unitPrice: z.number().nonnegative(),
  quantity: z.number().positive(),
  discount: z.number().nonnegative().optional(),
  taxType: z.enum(["A", "B", "C", "D", "E"]),
});

export const syncedSale = z.object({
  id: z.string().uuid(),
  branchId: z.string().uuid(),
  soldAt: z.string().datetime({ offset: true }).or(z.string().datetime()),
  buyerPin: z.string().regex(/^[AP]\d{9}[A-Z]$/i, "KRA PIN looks like A123456789B").optional().nullable(),
  buyerName: z.string().optional().nullable(),
  originalSaleId: z.string().uuid().optional().nullable(),
  lines: z.array(line).min(1),
  payments: z.array(z.object({ method: z.enum(["cash", "mpesa", "card", "credit"]), amount: z.number().nonnegative(), providerRef: z.string().optional() })).min(1),
});
export type SyncedSale = z.infer<typeof syncedSale>;

export const syncPushBody = z.object({ deviceId: z.string().min(1), sales: z.array(syncedSale).max(500) });
