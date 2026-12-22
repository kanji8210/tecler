/** What Postgres (or the connection to it) said went wrong. */
export interface DbFault {
  /** SQLSTATE such as "23505", or a connection code such as "ECONNREFUSED". */
  code: string;
  constraint?: string;
}

/**
 * Drizzle wraps driver errors: its own message is the failed SQL, and the real reason
 * is on `cause`. Read the reason from here, and never show the wrapper's message to anyone.
 */
export function dbFault(e: unknown): DbFault | null {
  for (let cur = e, depth = 0; cur instanceof Error && depth < 5; cur = cur.cause, depth++) {
    const { code, constraint_name, constraint } = cur as { code?: unknown; constraint_name?: string; constraint?: string };
    if (typeof code === "string") return { code, constraint: constraint_name ?? constraint };
  }
  return null;
}

const CONNECTION_CODES = new Set([
  "ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "ENOTFOUND", "EAI_AGAIN", "EPIPE",
  "CONNECT_TIMEOUT", "CONNECTION_CLOSED", "CONNECTION_ENDED", "CONNECTION_DESTROYED",
]);

/** True when the database couldn't be reached, was restarting or had no free connections. */
export function isConnectionFault(f: DbFault | null): boolean {
  return f != null && (CONNECTION_CODES.has(f.code) || /^(08|57P|53)/.test(f.code));
}
