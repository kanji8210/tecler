import "server-only";
import { randomUUID } from "node:crypto";
import { explainProductError, type ProductField } from "@tecler/module-inventory/errors";

/**
 * Turns a failed product save into something to show: the reason when we know it, otherwise a
 * reference that finds the full error in the server logs. Raw database errors never reach the page.
 */
export function productFailure(e: unknown, where: string): { error: string; fields?: Partial<Record<ProductField, string>> } {
  const known = explainProductError(e);
  if (known) return { error: known.message, fields: known.field && { [known.field]: known.message } };
  const reference = randomUUID().slice(0, 8);
  console.error(`[${where}] reference ${reference}`, e);
  return { error: `The server had a problem and nothing was saved. Nothing is wrong with what you typed. Try again in a minute; if it keeps happening, tell TECLER support and give them reference ${reference}.` };
}
