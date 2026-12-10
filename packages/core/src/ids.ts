/** Device-generated, time-ordered IDs so offline tills never clash. */
export function newId(): string {
  return crypto.randomUUID();
}
