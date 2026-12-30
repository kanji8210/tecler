import { sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT, PgTransactionConfig } from "drizzle-orm/pg-core";

// Any Drizzle Postgres database (postgres-js in the app, PGlite in tests).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyPgDb = PgDatabase<PgQueryResultHKT, any>;
export type TenantTx = Parameters<Parameters<AnyPgDb["transaction"]>[0]>[0];

/** The restricted role shop data is read and written as (created by migration 0023). */
export const APP_ROLE = "tecler_app";

/**
 * Run work inside a transaction scoped to one shop (organization).
 * Row-level security policies read `app.org_id`, so queries only ever see this shop's rows.
 *
 * When the connection's role is not tecler_app but may switch to it (for example Neon's
 * owner role on Vercel, which can have BYPASSRLS), the transaction switches to tecler_app,
 * so one connection string works and row-level security still applies.
 */
export async function withTenant<T>(db: AnyPgDb, orgId: string, work: (tx: TenantTx) => Promise<T>, config?: PgTransactionConfig): Promise<T> {
  if (!orgId) throw new Error("withTenant needs an organization id");
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.org_id', ${orgId}, true), case
      when current_user = ${APP_ROLE} then null
      when not exists (select 1 from pg_roles where rolname = ${APP_ROLE}) then null
      when pg_has_role(current_user, ${APP_ROLE},
        case when current_setting('server_version_num')::int >= 160000 then 'SET' else 'MEMBER' end)
      then set_config('role', ${APP_ROLE}, true)
    end`);
    return work(tx);
  }, config);
}
