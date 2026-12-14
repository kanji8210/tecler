import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { branches, events, sales, schema, sql, withTenant } from "@tecler/db";
import { createProduct, stockLevels, recordMovement } from "@tecler/module-inventory/server";
import { allocateInvoiceNo, recordSale } from "../src/server";

const migrationsFolder = fileURLToPath(new URL("../../../packages/db/migrations", import.meta.url));

let db: ReturnType<typeof drizzle<typeof schema>>;
let client: PGlite;
let branchA = "";
let productId = "";

beforeAll(async () => {
  client = new PGlite();
  db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder });
  // Two shops, created by the platform (superuser) before switching to the app role.
  await db.execute(sql`insert into "organization"(id, name, slug) values ('org_a','Mama Njeri Duka','mama-njeri'), ('org_b','Other Shop','other')`);
  // The app connects as an ordinary role so row-level security applies.
  await client.exec(`
    grant usage on schema core, inventory, pos to tecler_app;
    grant select, insert, update, delete on all tables in schema core, inventory, pos to tecler_app;
    grant usage on all sequences in schema core, inventory, pos to tecler_app;
    set role tecler_app;
  `);
  await withTenant(db, "org_a", async (tx) => {
    const [b] = await tx.insert(branches).values({ orgId: "org_a", name: "Main" }).returning();
    branchA = b!.id;
    const p = await createProduct(tx, "org_a", { name: "Sugar 2kg", barcode: "6161100000017", taxType: "B", unit: "pc", unitPrice: 349 });
    productId = p.id;
    await recordMovement(tx, { orgId: "org_a", branchId: branchA, productId, kind: "opening", quantity: 10 });
  });
});

const sale = () => ({
  id: "6f1c2c1e-0b7a-4c8e-9a51-2d3c4b5a6f70",
  branchId: branchA,
  soldAt: "2026-12-10T10:00:00Z",
  lines: [{ productId, itemCode: "KE1", classCode: "50161800", name: "Sugar 2kg", unitPrice: 349, quantity: 2, taxType: "B" as const }],
  payments: [{ method: "mpesa" as const, amount: 698, providerRef: "TLK123ABC" }],
});

describe("POS sales", () => {
  it("records a sale, reduces stock and emits sale.completed", async () => {
    const r = await withTenant(db, "org_a", (tx) => recordSale(tx, "org_a", "till-1", sale()));
    expect(r).toMatchObject({ status: "created", total: 698 });
    const levels = await withTenant(db, "org_a", (tx) => stockLevels(tx, branchA));
    expect(levels.get(productId)).toBe(8);
    const ev = await withTenant(db, "org_a", (tx) => tx.select().from(events));
    expect(ev.map((e) => e.type)).toEqual(["sale.completed"]);
  });

  it("ignores a retried push of the same sale", async () => {
    const r = await withTenant(db, "org_a", (tx) => recordSale(tx, "org_a", "till-1", sale()));
    expect(r.status).toBe("duplicate");
    const levels = await withTenant(db, "org_a", (tx) => stockLevels(tx, branchA));
    expect(levels.get(productId)).toBe(8);
  });

  it("hands out gapless eTIMS invoice numbers per branch", async () => {
    const nos: number[] = [];
    for (let i = 0; i < 3; i++) nos.push(await withTenant(db, "org_a", (tx) => allocateInvoiceNo(tx, "org_a", branchA)));
    expect(nos).toEqual([1, 2, 3]);
  });
});

describe("row-level security", () => {
  it("hides one shop's sales from another shop", async () => {
    const seen = await withTenant(db, "org_b", (tx) => tx.select().from(sales));
    expect(seen).toHaveLength(0);
  });

  it("blocks writing rows for another shop", async () => {
    await expect(
      withTenant(db, "org_a", (tx) => tx.insert(branches).values({ orgId: "org_b", name: "Sneaky" })),
    ).rejects.toThrow();
  });

  it("shows nothing when no shop is set", async () => {
    const seen = await db.select().from(sales);
    expect(seen).toHaveLength(0);
  });

  it("still isolates shops when connected as an owner that bypasses row-level security", async () => {
    // Like Neon's owner role on Vercel: withTenant switches to tecler_app for the transaction.
    await client.exec("reset role");
    try {
      expect(await db.select().from(sales)).toHaveLength(1);
      expect(await withTenant(db, "org_b", (tx) => tx.select().from(sales))).toHaveLength(0);
      expect(await withTenant(db, "org_a", (tx) => tx.select().from(sales))).toHaveLength(1);
      const [who] = (await db.execute(sql`select current_user as u`)).rows as { u: string }[];
      expect(who?.u).toBe("postgres");
    } finally {
      await client.exec("set role tecler_app");
    }
  });
});
