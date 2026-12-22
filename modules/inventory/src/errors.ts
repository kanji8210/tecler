import { dbFault, isConnectionFault } from "@tecler/db";
import type { ProductInput } from "./index";

export type ProductField = keyof ProductInput | "openingStock";

/** A reason a product couldn't be saved, worded for the person at the counter. */
export class ProductError extends Error {
  constructor(message: string, readonly field?: ProductField) {
    super(message);
    this.name = "ProductError";
  }
}

export const duplicateBarcode = (barcode?: string | null, usedBy?: string) =>
  new ProductError(
    `Barcode ${barcode ? `${barcode} ` : ""}is already used by ${usedBy ? `“${usedBy}”` : "another product"}. Check the code, or leave it empty.`,
    "barcode",
  );

/** The reason behind a failed save, or null when it's a fault nobody at the shop can fix. */
export function explainProductError(e: unknown): ProductError | null {
  if (e instanceof ProductError) return e;
  const fault = dbFault(e);
  if (!fault) return null;
  if (fault.code === "23505" && fault.constraint === "products_org_barcode_uq") return duplicateBarcode();
  if (fault.code === "22003") return new ProductError("One of the numbers is too big. Check the prices and stock.");
  if (isConnectionFault(fault)) {
    return new ProductError("TECLER couldn't reach its database. Nothing is wrong with what you typed. Wait a minute and check the product list before you try again.");
  }
  return null;
}
