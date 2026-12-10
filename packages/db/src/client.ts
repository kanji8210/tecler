import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type Schema = typeof schema;
export type Database = PostgresJsDatabase<Schema>;

let cached: Database | undefined;

/** True when a database is configured. The app shows a setup notice when it isn't. */
export function hasDatabase(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

/** Lazily create one pooled client per server process. */
export function getDb(): Database {
  if (cached) return cached;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env and point it at PostgreSQL.");
  const client = postgres(url, { max: Number(process.env.DATABASE_POOL_MAX ?? 10), prepare: false });
  cached = drizzle(client, { schema, casing: "snake_case" });
  return cached;
}
