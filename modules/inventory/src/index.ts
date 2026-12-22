import { defineModule } from "@tecler/platform";
import { z } from "zod";

export const inventoryModule = defineModule({
  id: "inventory",
  name: "TECLER Inventory",
  description: "Products, barcodes, KRA item codes and an append-only stock ledger.",
  minPlan: "duka",
  levels: {
    read: "See products and stock (no costs)",
    user: "Receive deliveries, record spoilage and breakages, stock takes",
    manager: "Create products, edit prices and costs, adjust stock, charge losses to staff",
    admin: "Inventory settings",
  },
  defaults: { manager: "manager", supervisor: "user", cashier: "read", stock_clerk: "user", accountant: "read" },
  permissions: {
    "inventory.view": "read",
    "inventory.receive": "user",
    "inventory.stock_take": "user",
    "inventory.transfer": "user",
    "inventory.edit": "manager",
    "inventory.adjust": "manager",
    "inventory.write_off": "user",
    "inventory.charge_staff": "manager",
    "inventory.view_cost": "manager",
    "inventory.sections": "admin",
    "inventory.settings": "admin",
  },
  nav: [
    { label: "Products", href: "/app/products", icon: "Package", minLevel: "read" },
    { label: "Import products", href: "/app/products/import", icon: "FileUp", minLevel: "manager" },
    { label: "Sections", href: "/app/products/sections", icon: "Tags", minLevel: "admin" },
    { label: "Stock", href: "/app/stock", icon: "Boxes", minLevel: "read" },
    { label: "Spoilage & adjustments", href: "/app/stock/adjustments", icon: "PackageX", minLevel: "user" },
    { label: "Staff charges", href: "/app/stock/charges", icon: "HandCoins", minLevel: "manager" },
  ],
  publishes: ["stock.low"],
  subscribes: ["sale.completed"],
});

/** The most the database can hold for a price (numeric 14,2) and for a quantity (numeric 14,3). */
export const MAX_PRICE = 999_999_999_999.99;
export const MAX_QUANTITY = 99_999_999_999.999;

const money = (label: string) =>
  z.coerce.number(`${label} must be a number, like 349 or 349.50.`).nonnegative(`${label} can't be below zero.`).max(MAX_PRICE, `${label} is too big.`);
const quantity = (label: string) =>
  z.coerce.number(`${label} must be a number.`).nonnegative(`${label} can't be below zero.`).max(MAX_QUANTITY, `${label} is too big.`);

/** Stock on the shelf when a product is first added. */
export const openingStock = quantity("Opening stock");

export const productInput = z.object({
  name: z.string("Enter the product name.").trim().min(1, "Enter the product name.").max(200, "Keep the product name under 200 characters."),
  barcode: z.string().trim().max(64, "That barcode is longer than 64 characters. Scan it again.").optional().nullable(),
  itemCode: z.string().max(40).optional().nullable(),
  classCode: z.string().max(20).optional().nullable(),
  taxType: z.enum(["A", "B", "C", "D", "E"], "Choose a KRA tax type from A to E.").default("B"),
  unit: z.string().default("pc"),
  unitPrice: money("Selling price"),
  costPrice: money("Cost price").optional().nullable(),
  reorderLevel: quantity("“Alert me below”").optional().nullable(),
  sectionId: z.string().uuid("Choose a section from the list.").optional().nullable(),
});
export type ProductInput = z.infer<typeof productInput>;

export const sectionName = z.string().trim().min(1, "Enter a section name").max(60, "Keep the name under 60 characters");

/** Offered to a new shop as a starting point; the shop keeps, renames or archives them. */
export const STARTER_SECTIONS = [
  "Fresh produce",
  "Groceries",
  "Drinks",
  "Dairy & bakery",
  "Household cleaning",
  "Personal care",
] as const;

export const ADJUSTMENT_REASONS = {
  spoilage: { label: "Spoilage (gone bad)", sign: -1 },
  breakage: { label: "Breakage", sign: -1 },
  expired: { label: "Expired", sign: -1 },
  damaged: { label: "Damaged", sign: -1 },
  theft: { label: "Theft or missing", sign: -1 },
  own_use: { label: "Shop or owner use", sign: -1 },
  found: { label: "Found stock", sign: 1 },
  count_correction: { label: "Count correction", sign: 0 },
} as const;
export type AdjustmentReason = keyof typeof ADJUSTMENT_REASONS;

/** Reasons that can be charged to a staff member. */
export const CHARGEABLE_REASONS: AdjustmentReason[] = ["breakage", "damaged", "theft", "spoilage", "expired"];

export const adjustmentInput = z
  .object({
    branchId: z.string().uuid(),
    reason: z.enum(Object.keys(ADJUSTMENT_REASONS) as [AdjustmentReason, ...AdjustmentReason[]]),
    note: z.string().trim().max(500).optional().nullable(),
    lines: z
      .array(
        z.object({
          productId: z.string().uuid(),
          /** Units. Losses are entered as positive numbers; count corrections may be signed. */
          quantity: z.coerce.number().refine((n) => n !== 0, "Quantity can't be zero"),
          unitCost: z.coerce.number().nonnegative().optional().nullable(),
        }),
      )
      .min(1, "Add at least one product"),
    /** Charge the loss to this staff member. */
    chargeTo: z
      .object({
        userId: z.string().min(1),
        /** "cost" charges what the shop paid, "price" charges the selling price, or give an amount. */
        basis: z.enum(["cost", "price", "amount"]).default("cost"),
        amount: z.coerce.number().nonnegative().optional().nullable(),
      })
      .optional()
      .nullable(),
  })
  .refine((a) => !a.chargeTo || CHARGEABLE_REASONS.includes(a.reason), { message: "Only losses can be charged to staff", path: ["chargeTo"] });
export type AdjustmentInput = z.input<typeof adjustmentInput>;

export const CHARGE_STATUSES = ["open", "deducted", "paid", "waived"] as const;
export type ChargeStatus = (typeof CHARGE_STATUSES)[number];
