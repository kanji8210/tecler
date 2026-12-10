import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema/index.ts",
  out: "./migrations",
  schemaFilter: ["public", "core", "inventory", "pos", "analytics"],
  dbCredentials: { url: process.env.DATABASE_URL ?? "postgres://localhost:5432/tecler" },
});
