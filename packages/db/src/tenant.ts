import { sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

// Any Drizzle Postgres database (postgres-js in the app, PGlite in tests).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyPgDb = PgDatabase<PgQueryResultHKT, any>;
export type TenantTx = Parameters<Parameters<AnyPgDb["transaction"]>[0]>[0];

/**
 * Run work inside a transaction scoped to one shop (organization).
 * Row-level security policies read `app.org_id`, so queries only ever see this shop's rows.
 */
export async function withTenant<T>(db: AnyPgDb, orgId: string, work: (tx: TenantTx) => Promise<T>): Promise<T> {
  if (!orgId) throw new Error("withTenant needs an organization id");
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.org_id', ${orgId}, true)`);
    return work(tx);
  });
}
