import { defineModule } from "@tecler/platform";
import { z } from "zod";

export const inventoryModule = defineModule({
  id: "inventory",
  name: "TECLER Inventory",
  description: "Products, barcodes, KRA item codes and an append-only stock ledger.",
  minPlan: "duka",
  levels: {
    read: "See products and stock (no costs)",
    user: "Receive deliveries, stock takes, transfers",
    manager: "Create products, edit prices and costs, adjust stock",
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
    "inventory.view_cost": "manager",
    "inventory.settings": "admin",
  },
  nav: [
    { label: "Products", href: "/app/products", icon: "Package", minLevel: "read" },
    { label: "Stock", href: "/app/stock", icon: "Boxes", minLevel: "read" },
  ],
  publishes: ["stock.low"],
  subscribes: ["sale.completed"],
});

export const productInput = z.object({
  name: z.string().min(1).max(200),
  barcode: z.string().max(64).optional().nullable(),
  itemCode: z.string().max(40).optional().nullable(),
  classCode: z.string().max(20).optional().nullable(),
  taxType: z.enum(["A", "B", "C", "D", "E"]).default("B"),
  unit: z.string().default("pc"),
  unitPrice: z.coerce.number().nonnegative(),
  costPrice: z.coerce.number().nonnegative().optional().nullable(),
  reorderLevel: z.coerce.number().nonnegative().optional().nullable(),
});
export type ProductInput = z.infer<typeof productInput>;
