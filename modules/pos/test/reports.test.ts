import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { branches, schema, sql, withTenant } from "@tecler/db";
import { assignSection, createProduct, createSection, listSections, addStarterSections } from "@tecler/module-inventory/server";
import { recordSale } from "../src/server";
import {
  listSales, parseSalesFilter, presetRange, previousPeriod, saleDetail, salesBreakdown, salesTotals, type SalesFilter,
} from "../src/reports";

const migrationsFolder = fileURLToPath(new URL("../../../packages/db/migrations", import.meta.url));

let db: ReturnType<typeof drizzle<typeof schema>>;
let client: PGlite;
let main = "";
let west = "";
let sugar = "";
let tomatoes = "";
let soap = "";
let groceries = "";
let fresh = "";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

beforeAll(async () => {
  client = new PGlite();
  db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder });
  await db.execute(sql`insert into "organization"(id, name, slug) values ('org_a','Mama Njeri Duka','mama-njeri'), ('org_b','Other Shop','other')`);
  await db.execute(sql`insert into "user"(id, name, email, email_verified, created_at, updated_at) values
    ('u_amina','Amina','a@example.com', true, now(), now()), ('u_brian','Brian','b@example.com', true, now(), now())`);
  await client.exec(`
    create role tecler_app;
    grant usage on schema core, inventory, pos to tecler_app;
    grant select, insert, update, delete on all tables in schema core, inventory, pos to tecler_app;
    grant usage on all sequences in schema core, inventory, pos to tecler_app;
    grant select on "user" to tecler_app;
    set role tecler_app;
  `);
  await withTenant(db, "org_a", async (tx) => {
    [main, west] = (await tx.insert(branches).values([{ orgId: "org_a", name: "Main" }, { orgId: "org_a", name: "Westlands" }]).returning()).map((b) => b.id) as [string, string];
    groceries = (await createSection(tx, "org_a", "Groceries")).id;
    fresh = (await createSection(tx, "org_a", "Fresh produce")).id;
    sugar = (await createProduct(tx, "org_a", { name: "Sugar 2kg", taxType: "B", unit: "pc", unitPrice: 348, costPrice: 290, sectionId: groceries })).id;
    tomatoes = (await createProduct(tx, "org_a", { name: "Tomatoes 1kg", taxType: "A", unit: "kg", unitPrice: 120, costPrice: 80, sectionId: fresh })).id;
    soap = (await createProduct(tx, "org_a", { name: "Bar soap", taxType: "B", unit: "pc", unitPrice: 116 })).id;
  });

  const line = (productId: string, name: string, unitPrice: number, quantity: number, discount = 0, taxType: "A" | "B" = "B") =>
    ({ productId, itemCode: "", classCode: "", name, unitPrice, quantity, discount, taxType });
  await withTenant(db, "org_a", async (tx) => {
    // Amina, Main, 10 Dec: sugar x2 and tomatoes x1, paid by M-Pesa.
    await recordSale(tx, "org_a", "till-1", {
      id: id(1), branchId: main, soldAt: "2026-12-10T07:00:00Z",
      lines: [line(sugar, "Sugar 2kg", 348, 2), line(tomatoes, "Tomatoes 1kg", 120, 1, 0, "A")],
      payments: [{ method: "mpesa", amount: 816, providerRef: "TLK123ABC" }],
    }, "u_amina");
    // Brian, Main, 10 Dec evening (Nairobi): soap x1 with 16 off, split cash and M-Pesa.
    await recordSale(tx, "org_a", "till-1", {
      id: id(2), branchId: main, soldAt: "2026-12-10T18:30:00Z",
      lines: [line(soap, "Bar soap", 116, 1, 16)],
      payments: [{ method: "cash", amount: 50 }, { method: "mpesa", amount: 50, providerRef: "TLK999XYZ" }],
    }, "u_brian");
    // Amina refunds one sugar on 11 Dec.
    await recordSale(tx, "org_a", "till-1", {
      id: id(3), branchId: main, soldAt: "2026-12-11T08:00:00Z", originalSaleId: id(1),
      lines: [line(sugar, "Sugar 2kg", 348, 1)],
      payments: [{ method: "mpesa", amount: 348 }],
    }, "u_amina");
    // Brian at Westlands on 9 Dec, the day before: tomatoes x3 cash.
    await recordSale(tx, "org_a", "till-2", {
      id: id(4), branchId: west, soldAt: "2026-12-09T09:00:00Z",
      lines: [line(tomatoes, "Tomatoes 1kg", 120, 3, 0, "A")],
      payments: [{ method: "cash", amount: 360 }],
    }, "u_brian");
  });
});

const base = (over: Partial<SalesFilter> = {}): SalesFilter => ({ from: "2026-12-10", to: "2026-12-11", branchIds: [main, west], type: "all", ...over });
const inShop = <T>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(db, "org_a", fn);

describe("sections", () => {
  it("adds only the starter sections a shop doesn't have yet", async () => {
    const added = await inShop((tx) => addStarterSections(tx, "org_a"));
    const names = (await inShop((tx) => listSections(tx))).map((s) => s.name);
    expect(added).toBe(4);
    expect(names.filter((n) => n === "Groceries")).toHaveLength(1);
    expect(names).toContain("Household cleaning");
  });

  it("counts the products in each section", async () => {
    const counts = Object.fromEntries((await inShop((tx) => listSections(tx))).map((s) => [s.name, s.products]));
    expect(counts).toMatchObject({ Groceries: 1, "Fresh produce": 1, "Household cleaning": 0 });
  });

  it("refuses a duplicate name", async () => {
    await expect(inShop((tx) => createSection(tx, "org_a", "Groceries"))).rejects.toThrow(/already exists/);
  });

  it("won't put a product in another shop's section", async () => {
    const other = await withTenant(db, "org_b", (tx) => createSection(tx, "org_b", "Theirs"));
    await expect(inShop((tx) => assignSection(tx, [soap], other.id))).rejects.toThrow(/doesn't exist/);
  });

  it("keeps the section each line was sold under", async () => {
    const lines = await inShop((tx) => tx.execute(sql`select section_id from pos.sale_lines where sale_id = ${id(1)}::uuid order by line_no`));
    const r = (Array.isArray(lines) ? lines : (lines as { rows: { section_id: string }[] }).rows) as { section_id: string }[];
    expect(r.map((x) => x.section_id)).toEqual([groceries, fresh]);
  });
});

describe("sales totals", () => {
  it("nets refunds and counts discounts across the period", async () => {
    const t = await inShop((tx) => salesTotals(tx, base()));
    expect(t).toMatchObject({ sales: 2, refunds: 1, salesTotal: 916, refundTotal: 348, net: 568, discounts: 16, gross: 932 });
    expect(t.avgSale).toBe(458);
    // Soap has no cost price, so the margin covers the sugar and tomatoes only.
    expect(t.linesWithoutCost).toBe(1);
    expect(t.margin).not.toBeNull();
  });

  it("filters by cashier, branch, payment method and type", async () => {
    expect((await inShop((tx) => salesTotals(tx, base({ cashierId: "u_brian" })))).net).toBe(100);
    expect((await inShop((tx) => salesTotals(tx, base({ from: "2026-12-09", branchIds: [west] })))).net).toBe(360);
    expect((await inShop((tx) => salesTotals(tx, base({ method: "split" })))).sales).toBe(1);
    expect((await inShop((tx) => salesTotals(tx, base({ method: "cash" })))).net).toBe(100);
    expect((await inShop((tx) => salesTotals(tx, base({ type: "refunds" })))).net).toBe(-348);
  });

  it("counts only matching lines when filtering by section", async () => {
    const t = await inShop((tx) => salesTotals(tx, base({ sectionId: groceries })));
    expect(t).toMatchObject({ sales: 1, refunds: 1, net: 348 });
    expect(t.margin).not.toBeNull();
    expect((await inShop((tx) => salesTotals(tx, base({ sectionId: "none" })))).net).toBe(100);
  });

  it("uses Nairobi days, so a 21:30 sale stays on its own day", async () => {
    const t = await inShop((tx) => salesTotals(tx, base({ from: "2026-12-10", to: "2026-12-10" })));
    expect(t.sales).toBe(2);
  });

  it("finds sales by M-Pesa code", async () => {
    const { rows } = await inShop((tx) => listSales(tx, base({ q: "tlk999" })));
    expect(rows.map((r) => r.id)).toEqual([id(2)]);
    expect(rows[0]!.methods.sort()).toEqual(["cash", "mpesa"]);
  });

  it("compares with the same number of days before", () => {
    expect(previousPeriod(base())).toMatchObject({ from: "2026-12-08", to: "2026-12-09" });
  });
});

describe("breakdowns", () => {
  it("groups by cashier", async () => {
    const b = await inShop((tx) => salesBreakdown(tx, base(), "cashier"));
    expect(b.rows.map((r) => [r.label, r.net])).toEqual([["Amina", 468], ["Brian", 100]]);
  });

  it("groups by section, with products outside any section together", async () => {
    const b = await inShop((tx) => salesBreakdown(tx, base(), "section"));
    expect(Object.fromEntries(b.rows.map((r) => [r.label, r.net]))).toEqual({ Groceries: 348, "Fresh produce": 120, "No section": 100 });
  });

  it("groups payments by method, counting each part of a split sale", async () => {
    const b = await inShop((tx) => salesBreakdown(tx, base(), "method"));
    expect(Object.fromEntries(b.rows.map((r) => [r.key, r.net]))).toEqual({ mpesa: 518, cash: 50 });
  });

  it("groups by day in order", async () => {
    const b = await inShop((tx) => salesBreakdown(tx, base({ from: "2026-12-09" }), "day"));
    expect(b.rows.map((r) => [r.key, r.net])).toEqual([["2026-12-09", 360], ["2026-12-10", 916], ["2026-12-11", -348]]);
  });
});

describe("sale detail", () => {
  it("shows lines and payments for a sale in the user's branches only", async () => {
    const d = await inShop((tx) => saleDetail(tx, id(1), [main]));
    expect(d?.lines.map((l) => l.section)).toEqual(["Groceries", "Fresh produce"]);
    expect(d?.payments[0]).toMatchObject({ method: "mpesa", providerRef: "TLK123ABC" });
    expect(await inShop((tx) => saleDetail(tx, id(1), [west]))).toBeNull();
  });

  it("is invisible to another shop", async () => {
    expect(await withTenant(db, "org_b", (tx) => saleDetail(tx, id(1), [main]))).toBeNull();
  });
});

describe("filter parsing", () => {
  it("defaults to today and reads presets", () => {
    expect(parseSalesFilter({}, "2026-12-13")).toMatchObject({ period: "today", from: "2026-12-13", to: "2026-12-13", type: "all" });
    expect(presetRange("week", "2026-12-13")).toEqual({ from: "2026-12-07", to: "2026-12-13" });
    expect(presetRange("last_month", "2026-12-13")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
  });

  it("drops anything malformed", () => {
    const f = parseSalesFilter({ from: "2026-12-10", to: "2026-12-01", section: "drop table", method: "bitcoin", product: "x" }, "2026-12-13");
    expect(f).toMatchObject({ period: "custom", from: "2026-12-01", to: "2026-12-10", sectionId: undefined, method: undefined, productId: undefined });
  });
});
