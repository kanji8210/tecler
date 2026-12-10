import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { branches, forecasts, productDays, reorderRules, schema, sql, withTenant } from "@tecler/db";
import { createProduct, recordMovement } from "@tecler/module-inventory/server";
import { recordSale } from "@tecler/module-pos/server";
import { addDays, nairobiToday } from "../src/index";
import { loadPerformance, refreshProductDays, saveReorderRule } from "../src/server";

const migrationsFolder = fileURLToPath(new URL("../../../packages/db/migrations", import.meta.url));
let db: ReturnType<typeof drizzle<typeof schema>>;
let client: PGlite;
let branchA = "";
let unga = "";
let soap = "";
const today = nairobiToday();

const uuid = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`;

beforeAll(async () => {
  client = new PGlite();
  db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder });
  await client.exec(`
    insert into "organization"(id, name, slug, created_at) values ('org_a','Duka A','a', now()), ('org_b','Duka B','b', now());
    create role tecler_app;
    grant usage on schema core, inventory, pos, analytics to tecler_app;
    grant select, insert, update, delete on all tables in schema core, inventory, pos, analytics to tecler_app;
    grant usage on all sequences in schema core, inventory, pos to tecler_app;
    set role tecler_app;
  `);
  await withTenant(db, "org_a", async (tx) => {
    const [b] = await tx.insert(branches).values({ orgId: "org_a", name: "Main" }).returning();
    branchA = b!.id;
    unga = (await createProduct(tx, "org_a", { name: "Unga 2kg", taxType: "B", unit: "pc", unitPrice: 200, costPrice: 160 })).id;
    soap = (await createProduct(tx, "org_a", { name: "Soap", taxType: "B", unit: "pc", unitPrice: 50, costPrice: 30 })).id;
    await recordMovement(tx, { orgId: "org_a", branchId: branchA, productId: unga, kind: "opening", quantity: 2000 });
    await recordMovement(tx, { orgId: "org_a", branchId: branchA, productId: soap, kind: "opening", quantity: 40 });
    // 70 days of Unga sales, 10 a day, plus one Soap sale and one Unga return.
    for (let i = 0; i < 70; i++) {
      await recordSale(tx, "org_a", "till-1", {
        id: uuid(i + 1), branchId: branchA, soldAt: `${addDays(today, -i)}T09:00:00+03:00`,
        lines: [{ productId: unga, itemCode: "", classCode: "", name: "Unga 2kg", unitPrice: 200, quantity: 10, taxType: "B" }],
        payments: [{ method: "cash", amount: 2000 }],
      });
    }
    await recordSale(tx, "org_a", "till-1", {
      id: uuid(500), branchId: branchA, soldAt: `${today}T10:00:00+03:00`,
      lines: [{ productId: soap, itemCode: "", classCode: "", name: "Soap", unitPrice: 50, quantity: 1, taxType: "B" }],
      payments: [{ method: "cash", amount: 50 }],
    });
    await recordSale(tx, "org_a", "till-1", {
      id: uuid(501), branchId: branchA, soldAt: `${today}T11:00:00+03:00`, originalSaleId: uuid(1),
      lines: [{ productId: unga, itemCode: "", classCode: "", name: "Unga 2kg", unitPrice: 200, quantity: 2, taxType: "B" }],
      payments: [{ method: "cash", amount: 400 }],
    });
  });
});

describe("daily facts", () => {
  it("builds one row per product and day, net of credit notes", async () => {
    await withTenant(db, "org_a", (tx) => refreshProductDays(tx, "org_a"));
    const rows = await withTenant(db, "org_a", (tx) => tx.select().from(productDays).where(sql`day = ${today}::date`));
    const ungaToday = rows.find((r) => r.productId === unga)!;
    expect(Number(ungaToday.units)).toBe(8);
    expect(Number(ungaToday.revenue)).toBe(1600);
    expect(Number(ungaToday.cost)).toBe(1280);
    const all = await withTenant(db, "org_a", (tx) => tx.select().from(productDays));
    expect(all).toHaveLength(71);
  });

  it("is safe to run again", async () => {
    await withTenant(db, "org_a", (tx) => refreshProductDays(tx, "org_a"));
    const all = await withTenant(db, "org_a", (tx) => tx.select().from(productDays));
    expect(all).toHaveLength(71);
  });
});

describe("product performance", () => {
  it("reports grades, margin, forecast and stores the forecast", async () => {
    const report = await withTenant(db, "org_a", (tx) => loadPerformance(tx, { branchId: branchA, advanced: true }));
    const u = report.find((r) => r.productId === unga)!;
    expect(u.abc).toBe("A");
    expect(u.grossMargin).toBeCloseTo(0.2, 5);
    expect(u.velocity28).toBeCloseTo((27 * 10 + 8) / 28, 5);
    expect(u.onHand).toBe(2000 - 700 + 2);
    expect(u.forecast?.nextWeek.mid).toBeGreaterThan(50);
    const s = report.find((r) => r.productId === soap)!;
    expect(s.abc).toBe("C");
    expect(s.forecast).toBeNull(); // one sale is not 8 weeks of history
    const stored = await withTenant(db, "org_a", (tx) => tx.select().from(forecasts));
    expect(stored.filter((f) => f.productId === unga)).toHaveLength(14);
  });

  it("suggests a reorder from a min/max rule", async () => {
    await withTenant(db, "org_a", (tx) =>
      saveReorderRule(tx, "org_a", "u1", { productId: soap, branchId: branchA, minQty: 50, maxQty: 120, leadTimeDays: 2, supplier: "Bidco" }),
    );
    const report = await withTenant(db, "org_a", (tx) => loadPerformance(tx, { branchId: branchA, advanced: true }));
    expect(report.find((r) => r.productId === soap)!.suggestion).toMatchObject({ quantity: 81, reason: "below_min", supplier: "Bidco" });
  });

  it("removes a rule when min and max are cleared", async () => {
    await withTenant(db, "org_a", (tx) => saveReorderRule(tx, "org_a", "u1", { productId: soap, branchId: branchA, leadTimeDays: 7 }));
    const rules = await withTenant(db, "org_a", (tx) => tx.select().from(reorderRules));
    expect(rules).toHaveLength(0);
  });
});

describe("row-level security", () => {
  it("hides one shop's analytics from another", async () => {
    const facts = await withTenant(db, "org_b", (tx) => tx.select().from(productDays));
    expect(facts).toHaveLength(0);
    const f = await withTenant(db, "org_b", (tx) => tx.select().from(forecasts));
    expect(f).toHaveLength(0);
  });

  it("refreshing another shop's facts copies nothing across", async () => {
    await withTenant(db, "org_b", (tx) => refreshProductDays(tx, "org_b"));
    const facts = await withTenant(db, "org_b", (tx) => tx.select().from(productDays));
    expect(facts).toHaveLength(0);
  });

  it("blocks writing a rule for another shop", async () => {
    await expect(
      withTenant(db, "org_b", (tx) => saveReorderRule(tx, "org_a", "u1", { productId: soap, branchId: branchA, minQty: 1, leadTimeDays: 7 })),
    ).rejects.toThrow();
  });
});
