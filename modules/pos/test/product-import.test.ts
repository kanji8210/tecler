// Product import lives in the inventory module; its database test runs here, where PGlite is set up.
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { branches, products, schema, sql, withTenant } from "@tecler/db";
import { importProducts, parseCsv, parseTaxType, planImport } from "@tecler/module-inventory/import";
import { listSections, stockLevels } from "@tecler/module-inventory/server";

const migrationsFolder = fileURLToPath(new URL("../../../packages/db/migrations", import.meta.url));
const ORG = "org_import";
let db: ReturnType<typeof drizzle<typeof schema>>;
let branch = "";

beforeAll(async () => {
  const client = new PGlite();
  db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder });
  await db.execute(sql`insert into "organization"(id, name, slug) values (${ORG}, 'Githurai Wholesalers', 'githurai')`);
  await client.exec(`
    create role tecler_app;
    grant usage on schema core, inventory, pos to tecler_app;
    grant select, insert, update, delete on all tables in schema core, inventory, pos to tecler_app;
    grant usage on all sequences in schema core, inventory, pos to tecler_app;
    set role tecler_app;
  `);
  branch = await withTenant(db, ORG, async (tx) => (await tx.insert(branches).values({ orgId: ORG, name: "Main" }).returning())[0]!.id);
});

const CSV = `Product Name,Barcode,Selling Price,Cost Price,VAT,Category,Qty,Reorder Level
"Sugar 2kg",6161100000017,"KES 1,349.00",1200,16%,Groceries,24,6
Maize flour 2kg,6161100000055,189,160,exempt,Groceries,40,
"Tomatoes, per kg",,120,80,zero,Fresh produce,15,
`;

describe("product import", () => {
  it("reads quoted CSV with commas inside fields and semicolon files", () => {
    expect(parseCsv('a,b\n"x, y","say ""hi"""\n')).toEqual([["a", "b"], ["x, y", 'say "hi"']]);
    expect(parseCsv("name;price\r\nSoap;230\r\n")).toEqual([["name", "price"], ["Soap", "230"]]);
  });

  it("understands the tax words shops use", () => {
    expect(["", "16%", "VAT", "8", "exempt", "Zero rated", "D", "x"].map(parseTaxType)).toEqual(["B", "B", "B", "E", "A", "C", "D", null]);
  });

  it("checks every row and reports problems by line", () => {
    const plan = planImport(`name,barcode,price,tax\nBread,6.16E+12,70,C\n,123,50,B\nMilk,555,abc,A\nSoda,777,70,B\nJuice,777,90,B\n`);
    expect(plan.rows.map((r) => r.name)).toEqual(["Soda"]);
    expect(plan.errors.map((e) => e.line)).toEqual([2, 3, 4, 6]);
    expect(plan.errors[0]!.message).toContain("format the column as text");
    expect(plan.errors[3]!.message).toContain("same barcode as line 5");
    expect(planImport("barcode,cost\n1,2\n").errors[0]!.message).toContain("product name");
  });

  it("adds new products with sections and opening stock", async () => {
    const plan = planImport(CSV);
    expect(plan.errors).toEqual([]);
    expect(plan.rows[0]).toMatchObject({ name: "Sugar 2kg", unitPrice: 1349, costPrice: 1200, taxType: "B", section: "Groceries", openingStock: 24, reorderLevel: 6 });
    const r = await withTenant(db, ORG, (tx) => importProducts(tx, ORG, branch, plan.rows));
    expect(r).toEqual({ created: 3, updated: 0, sectionsCreated: 2, stockAdded: 3 });
    const levels = await withTenant(db, ORG, (tx) => stockLevels(tx, branch));
    expect([...levels.values()].sort((a, b) => a - b)).toEqual([15, 24, 40]);
    const secs = await withTenant(db, ORG, (tx) => listSections(tx));
    expect(secs.map((s) => [s.name, s.products]).sort()).toEqual([["Fresh produce", 1], ["Groceries", 2]]);
  });

  it("updates prices on a second import without adding stock twice", async () => {
    const again = planImport(CSV.replace("1,349.00", "1,399.00").replace("Tomatoes, per kg\",,120", "Tomatoes, per kg\",,130"));
    const r = await withTenant(db, ORG, (tx) => importProducts(tx, ORG, branch, again.rows));
    expect(r).toEqual({ created: 0, updated: 3, sectionsCreated: 0, stockAdded: 0 });
    const rows = await withTenant(db, ORG, (tx) => tx.select({ name: products.name, price: products.unitPrice }).from(products));
    expect(Object.fromEntries(rows.map((p) => [p.name, Number(p.price)]))).toEqual({ "Sugar 2kg": 1399, "Maize flour 2kg": 189, "Tomatoes, per kg": 130 });
    const levels = await withTenant(db, ORG, (tx) => stockLevels(tx, branch));
    expect([...levels.values()].sort((a, b) => a - b)).toEqual([15, 24, 40]);
  });
});
