// Product errors live in the inventory module; the database test runs here, where PGlite is set up.
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { products, schema, sql, withTenant } from "@tecler/db";
import { productInput } from "@tecler/module-inventory";
import { explainProductError } from "@tecler/module-inventory/errors";
import { planImport } from "@tecler/module-inventory/import";
import { createProduct } from "@tecler/module-inventory/server";

const migrationsFolder = fileURLToPath(new URL("../../../packages/db/migrations", import.meta.url));
const ORG = "org_errors";
let db: ReturnType<typeof drizzle<typeof schema>>;

const sugar = { name: "Sugar 2kg", barcode: "6161100000017", taxType: "B" as const, unit: "pc", unitPrice: 349 };
const failure = async (work: Promise<unknown>) => explainProductError(await work.then(() => null, (e: unknown) => e));

beforeAll(async () => {
  const client = new PGlite();
  db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder });
  await db.execute(sql`insert into "organization"(id, name, slug) values (${ORG}, 'Errors Duka', 'errors'), ('org_other', 'Other Duka', 'other')`);
  await client.exec(`
    grant usage on schema core, inventory, pos to tecler_app;
    grant select, insert, update, delete on all tables in schema core, inventory, pos to tecler_app;
    set role tecler_app;
  `);
  await withTenant(db, ORG, (tx) => createProduct(tx, ORG, sugar));
});

describe("why a product wasn't added", () => {
  it("names the product that already has the barcode, ignoring spaces around it", async () => {
    const e = await failure(withTenant(db, ORG, (tx) => createProduct(tx, ORG, { ...sugar, name: "Copy", barcode: " 6161100000017 " })));
    expect(e?.field).toBe("barcode");
    expect(e?.message).toContain("6161100000017 is already used by “Sugar 2kg”");
  });

  it("lets another shop use the same barcode", async () => {
    await withTenant(db, "org_other", (tx) => createProduct(tx, "org_other", sugar));
  });

  it("explains database refusals without showing SQL", async () => {
    // Straight inserts skip the friendly checks, as two tills saving at the same moment would.
    const insert = (v: object) => withTenant(db, ORG, (tx) => tx.insert(products).values({ orgId: ORG, name: "Raw", unitPrice: "1", ...v }));
    const dup = await failure(insert({ barcode: sugar.barcode }));
    expect(dup?.message).toContain("already used by another product");
    const big = await failure(insert({ unitPrice: "9999999999999" }));
    expect(big?.message).toContain("too big");
    for (const e of [dup, big]) expect(e?.message).not.toMatch(/insert into|Failed query/i);
  });

  it("says when the section is gone, and when the database can't be reached", async () => {
    const gone = await failure(withTenant(db, ORG, (tx) => createProduct(tx, ORG, { ...sugar, barcode: null, sectionId: "7b0f4a52-5a0e-4c57-9d0e-0d6a3e0f8f11" })));
    expect(gone?.field).toBe("sectionId");
    const down = new Error("Failed query: insert", { cause: Object.assign(new Error("connect"), { code: "ECONNREFUSED" }) });
    expect(explainProductError(down)?.message).toContain("couldn't reach its database");
    expect(explainProductError(new Error("boom"))).toBeNull();
  });

  it("gives a plain reason for each bad field", () => {
    const r = productInput.safeParse({ name: "  ", taxType: "Z", unitPrice: undefined, costPrice: -1, reorderLevel: 1e12 });
    expect(r.error?.issues.map((i) => i.message)).toEqual([
      "Enter the product name.",
      "Choose a KRA tax type from A to E.",
      "Selling price must be a number, like 349 or 349.50.",
      "Cost price can't be below zero.",
      "“Alert me below” is too big.",
    ]);
  });

  it("names the import line whose price is too big", () => {
    expect(planImport("name,price\nGold,9999999999999\n").errors).toEqual([{ line: 2, message: "Gold: selling price is too big" }]);
  });
});
