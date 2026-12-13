import { defineModule } from "@tecler/platform";
import { z } from "zod";

/**
 * Procurement: supplier register, purchase orders, goods received notes (GRN) and returns to
 * suppliers. Stock only changes through GRNs and returns, never through the order itself.
 */
export const procurementModule = defineModule({
  id: "procurement",
  name: "TECLER Procurement",
  description: "Suppliers, purchase orders, goods received and returns to suppliers.",
  minPlan: "duka",
  core: true,
  requires: ["inventory"],
  levels: {
    read: "See suppliers and orders (no costs)",
    user: "Receive deliveries and send goods back to suppliers",
    manager: "Register suppliers, raise and send purchase orders, close supplier credits",
    admin: "Procurement settings",
  },
  defaults: { manager: "manager", supervisor: "user", stock_clerk: "user", accountant: "read" },
  permissions: {
    "procurement.view": "read",
    "procurement.receive": "user",
    "procurement.return": "user",
    "procurement.order": "manager",
    "procurement.suppliers": "manager",
    "procurement.view_cost": "user",
  },
  nav: [
    { label: "Suppliers", href: "/app/procurement/suppliers", icon: "Truck", minLevel: "read" },
    { label: "Purchase orders", href: "/app/procurement/orders", icon: "ClipboardList", minLevel: "read" },
    { label: "Receive goods", href: "/app/procurement/receipts", icon: "PackageCheck", minLevel: "user" },
    { label: "Returns to supplier", href: "/app/procurement/returns", icon: "Undo2", minLevel: "user" },
  ],
  publishes: ["goods.received", "supplier.return"],
});

const optionalText = (max = 200) => z.string().trim().max(max).optional().nullable().transform((v) => (v ? v : null));

export const supplierInput = z.object({
  name: z.string().trim().min(2, "Enter the supplier's name").max(160),
  contactName: optionalText(),
  phone: optionalText(20),
  email: z.string().trim().toLowerCase().email("Enter a valid email").optional().nullable().or(z.literal("").transform(() => null)),
  kraPin: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[AP]\d{9}[A-Z]$/, "KRA PIN looks like P051234567X")
    .optional()
    .nullable()
    .or(z.literal("").transform(() => null)),
  address: optionalText(300),
  paymentTermsDays: z.coerce.number().int().min(0).max(365).default(0),
});
export type SupplierInput = z.input<typeof supplierInput>;

const line = z.object({
  productId: z.string().uuid(),
  quantity: z.coerce.number().positive("Quantity must be more than zero"),
  unitCost: z.coerce.number().nonnegative(),
});

export const purchaseOrderInput = z.object({
  branchId: z.string().uuid(),
  supplierId: z.string().uuid(),
  expectedAt: z.coerce.date().optional().nullable(),
  note: optionalText(500),
  lines: z.array(line).min(1, "Add at least one product"),
});
export type PurchaseOrderInput = z.input<typeof purchaseOrderInput>;

export const goodsReceiptInput = z.object({
  branchId: z.string().uuid(),
  supplierId: z.string().uuid(),
  poId: z.string().uuid().optional().nullable(),
  supplierInvoiceNo: optionalText(60),
  deliveryNoteNo: optionalText(60),
  note: optionalText(500),
  /** Update each product's cost price to the latest delivery cost. */
  updateCostPrices: z.boolean().default(true),
  lines: z
    .array(line.extend({ batchNo: optionalText(60), expiresOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal("").transform(() => null)) }))
    .min(1, "Add at least one product"),
});
export type GoodsReceiptInput = z.input<typeof goodsReceiptInput>;

export const RETURN_REASONS = {
  damaged: "Damaged on delivery",
  expired: "Expired or near expiry",
  wrong_item: "Wrong item or over-supplied",
  quality: "Poor quality or recalled",
  slow_moving: "Slow moving (agreed with supplier)",
} as const;
export type ReturnReason = keyof typeof RETURN_REASONS;

export const supplierReturnInput = z.object({
  branchId: z.string().uuid(),
  supplierId: z.string().uuid(),
  receiptId: z.string().uuid().optional().nullable(),
  reason: z.enum(Object.keys(RETURN_REASONS) as [ReturnReason, ...ReturnReason[]]),
  note: optionalText(500),
  lines: z.array(line.extend({ unitCost: z.coerce.number().nonnegative().optional().nullable() })).min(1, "Add at least one product"),
});
export type SupplierReturnInput = z.input<typeof supplierReturnInput>;
