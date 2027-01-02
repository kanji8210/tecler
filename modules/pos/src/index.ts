import { defineModule } from "@tecler/platform";
import { z } from "zod";

export const posModule = defineModule({
  id: "pos",
  name: "TECLER POS",
  description: "Offline-first till, receipts, payments and KRA eTIMS invoicing.",
  minPlan: "duka",
  requires: ["inventory"],
  levels: {
    read: "See sales and reports",
    user: "Sell, take payments, discounts within their limit",
    manager: "Void, refund, change prices at the till, approve over-limit actions",
    admin: "Till and receipt settings",
  },
  defaults: { manager: "manager", supervisor: "manager", cashier: "user", accountant: "read" },
  permissions: {
    "pos.sell": "user",
    "pos.discount": "user",
    "pos.credit_sale": "user",
    "pos.open_drawer": "user",
    "pos.void": "manager",
    "pos.refund": "manager",
    "pos.price_override": "manager",
    "pos.approve": "manager",
    "pos.shift_close": "manager",
    "pos.reports": "read",
    /** Make delivery notes, send them out and record what the customer received. */
    "pos.deliver": "user",
    "pos.settings": "admin",
  },
  nav: [
    { label: "Till", href: "/till", icon: "ShoppingCart", minLevel: "user" },
    { label: "Sales", href: "/app/sales", icon: "Receipt", minLevel: "read" },
    { label: "Deliveries", href: "/app/deliveries", icon: "MapPin", minLevel: "read" },
    { label: "Shifts", href: "/app/sales/shifts", icon: "Clock", minLevel: "manager" },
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
  payments: z.array(z.object({
    method: z.enum(["cash", "mpesa", "card", "credit"]),
    amount: z.number().nonnegative(),
    /** M-Pesa receipt, card approval code or Pesapal confirmation code. */
    providerRef: z.string().max(80).optional(),
    /** The till payment request (M-Pesa prompt or Pesapal page) this payment came from. */
    requestId: z.string().uuid().optional(),
    /** Cash handed back to the customer, for cash payments above the amount due. */
    change: z.number().nonnegative().optional(),
  })).min(1),
});
export type SyncedSale = z.infer<typeof syncedSale>;

export const syncPushBody = z.object({
  deviceId: z.string().min(1),
  sales: z.array(syncedSale).max(500),
  /** What the device still holds after this push, for the back office's device list. */
  status: z
    .object({
      pending: z.number().int().nonnegative(),
      failed: z.number().int().nonnegative(),
      oldestPendingAt: z.string().datetime().optional().nullable(),
      installed: z.boolean().optional(),
      appVersion: z.string().max(40).optional().nullable(),
    })
    .optional()
    .nullable(),
});
