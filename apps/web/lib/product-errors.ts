import "server-only";
import { explainProductError, type ProductField } from "@tecler/module-inventory/errors";
import { serverFault } from "./server-fault";

/**
 * Turns a failed product save into something to show: the reason when we know it, otherwise a
 * reference that finds the full error in the server logs. Raw database errors never reach the page.
 */
export function productFailure(e: unknown, where: string): { error: string; fields?: Partial<Record<ProductField, string>> } {
  const known = explainProductError(e);
  if (known) return { error: known.message, fields: known.field && { [known.field]: known.message } };
  return { error: serverFault(e, where) };
}
