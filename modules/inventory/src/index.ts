import { defineModule } from "@tecler/platform";
import { z } from "zod";

export const inventoryModule = defineModule({
  id: "inventory",
  name: "TECLER Inventory",
  description: "Products, barcodes, KRA item codes and an append-only stock ledger.",
  minPlan: "duka",
  permissions: {
    "inventory.view": ["owner", "admin", "manager", "cashier"],
    "inventory.edit": ["owner", "admin", "manager"],
    "inventory.adjust": ["owner", "admin", "manager"],
  },
  nav: [
    { label: "Products", href: "/app/products", icon: "Package", roles: ["owner", "admin", "manager"] },
    { label: "Stock", href: "/app/stock", icon: "Boxes", roles: ["owner", "admin", "manager"] },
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
