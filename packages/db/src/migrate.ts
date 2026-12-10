import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { fileURLToPath } from "node:url";

// Neon on Vercel also sets a direct (unpooled) URL, which is better for migrations.
const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!url) {
  // "--if-configured" lets the web build call this without failing when no database is set yet.
  if (process.argv.includes("--if-configured")) {
    console.log("No DATABASE_URL, skipping migrations");
    process.exit(0);
  }
  console.error("DATABASE_URL is not set");
  process.exit(1);
}
const client = postgres(url, { max: 1 });
await migrate(drizzle(client), { migrationsFolder: fileURLToPath(new URL("../migrations", import.meta.url)) });
await client.end();
console.log("Migrations applied");
