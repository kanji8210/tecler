import "server-only";
import { randomUUID } from "node:crypto";

/** Logs an unexpected error and returns a message with the reference that finds it in the logs. */
export function serverFault(e: unknown, where: string): string {
  const reference = randomUUID().slice(0, 8);
  console.error(`[${where}] reference ${reference}`, e);
  return `The server had a problem and nothing was saved. Nothing is wrong with what you typed. Try again in a minute; if it keeps happening, tell TECLER support and give them reference ${reference}.`;
}
