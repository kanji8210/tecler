import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { branches, demandForecasts, reorderRules, schema, withTenant } from "@tecler/db";
import { buildPerformance, loadSeries, performanceWithFreshForecasts, refreshForecasts, reorderList, saveReorderRule } from "../src/server";

const migrationsFolder = fileURLToPath(new URL("../../../packages/db/migrations", import.meta.url));
let db: ReturnType<typeof drizzle<typeof schema>>;
let client: PGlite;
let branchA = "";
let branchB = "";
const ids = { unga: "", sugar: "", candles: "", oldstock: "" };

beforeAll(async () => {
  client = new PGlite();
  db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder });
  await client.exec(`
    insert into "organization"(id, name, slug, created_at) values ('org_a','Duka A','a', now()), ('org_b','Duka B','b', now());
    create role tecler_app;
    grant usage on schema core, inventory, pos to tecler_app;
    grant select, insert, update, delete on all tables in schema core, inventory, pos to tecler_app;
    set role tecler_app;
  `);
  await withTenant(db, "org_a", async (tx) => {
    const [b] = await tx.insert(branches).values({ orgId: "org_a", name: "Kawangware" }).returning();
    branchA = b!.id;
  });
  await withTenant(db, "org_b", async (tx) => {
    const [b] = await tx.insert(branches).values({ orgId: "org_b", name: "Other" }).returning();
    branchB = b!.id;
  });

  // 70 days of history at noon Nairobi time: unga sells 10 a day (20 on Saturdays), sugar 2 every
  // third day, candles stopped selling 65 days ago, old stock never sold.
  await client.exec(`set app.org_id = 'org_a'`);
  const q = await client.query<{ id: string; name: string }>(`
    with p as (
      insert into inventory.products(org_id, name, unit_price, cost_price, reorder_level) values
        ('org_a','Unga 2kg', 230, 180, null), ('org_a','Sugar 1kg', 160, 140, 5),
        ('org_a','Candles', 20, 12, null), ('org_a','Old stock', 50, 40, null)
      returning id, name)
    select id, name from p`);
  for (const r of q.rows) {
    if (r.name.startsWith("Unga")) ids.unga = r.id;
    if (r.name.startsWith("Sugar")) ids.sugar = r.id;
    if (r.name === "Candles") ids.candles = r.id;
    if (r.name === "Old stock") ids.oldstock = r.id;
  }
  await client.exec(`
    set app.org_id = 'org_a';
    insert into inventory.stock_movements(org_id, branch_id, product_id, kind, quantity, created_at) values
      ('org_a','${branchA}','${ids.unga}','opening', 1000, now() - interval '80 days'),
      ('org_a','${branchA}','${ids.sugar}','opening', 60, now() - interval '80 days'),
      ('org_a','${branchA}','${ids.candles}','opening', 40, now() - interval '80 days'),
      ('org_a','${branchA}','${ids.oldstock}','opening', 10, now() - interval '80 days');
    create temp table plan as
      select d, p.id as product_id, p.unit_price,
        case when p.id = '${ids.unga}' then (case when extract(dow from ((now() at time zone 'Africa/Nairobi')::date - d)) = 6 then 20 else 10 end)
             when p.id = '${ids.sugar}' then (case when d % 3 = 0 then 2 else 0 end)
             when p.id = '${ids.candles}' then (case when d > 65 then 1 else 0 end)
             else 0 end as qty
      from generate_series(1, 70) d cross join inventory.products p;
    insert into pos.sales(id, org_id, branch_id, device_id, total_taxable, total_tax, total, sold_at)
      select gen_random_uuid(), 'org_a', '${branchA}', 'till-1', 0, 0, 0,
        (((now() at time zone 'Africa/Nairobi')::date - d) + time '12:00') at time zone 'Africa/Nairobi'
      from generate_series(1, 70) d;
    insert into pos.sale_lines(org_id, sale_id, line_no, product_id, name, tax_type, unit_price, quantity, taxable, tax, total)
      select 'org_a', s.id, row_number() over (partition by s.id), pl.product_id, 'x', 'B', pl.unit_price, pl.qty,
        round(pl.qty * pl.unit_price / 1.16, 2), round(pl.qty * pl.unit_price - pl.qty * pl.unit_price / 1.16, 2), pl.qty * pl.unit_price
      from pos.sales s join plan pl on ((s.sold_at at time zone 'Africa/Nairobi')::date = (now() at time zone 'Africa/Nairobi')::date - pl.d)
      where pl.qty > 0;
    insert into inventory.stock_movements(org_id, branch_id, product_id, kind, quantity, created_at)
      select 'org_a', '${branchA}', pl.product_id, 'sale', -pl.qty,
        (((now() at time zone 'Africa/Nairobi')::date - pl.d) + time '12:00') at time zone 'Africa/Nairobi'
      from plan pl where pl.qty > 0;
    reset app.org_id;
  `);
});

describe("analytics on the sales ledger", () => {
  it("builds daily series with today last", async () => {
    const s = await withTenant(db, "org_a", (tx) => loadSeries(tx, branchA, 120));
    const unga = s.find((x) => x.productId === ids.unga)!;
    expect(unga.units).toHaveLength(120);
    expect(unga.units.at(-1)).toBe(0); // nothing sold yet today
    expect(unga.units.at(-2)).toBeGreaterThanOrEqual(10);
    expect(unga.onHand).toBe(1000 - unga.units.reduce((a, b) => a + b, 0));
  });

  it("refreshes forecasts and grades products", async () => {
    const r = await withTenant(db, "org_a", (tx) => refreshForecasts(tx, "org_a", branchA));
    expect(r.forecasts).toBe(3); // old stock never sold, so it has no forecast
    const rep = await withTenant(db, "org_a", (tx) => buildPerformance(tx, branchA, 30));
    const unga = rep.rows.find((p) => p.productId === ids.unga)!;
    expect(unga.abc).toBe("A");
    expect(unga.forecast!.next7.mid).toBeGreaterThan(70);
    expect(unga.forecast!.next7.mid).toBeLessThan(95);
    expect(unga.marginPct).toBeCloseTo(50 / 230, 2); // VAT comes off price and cost alike
    expect(unga.gmroi).toBeGreaterThan(0);
    const candles = rep.rows.find((p) => p.productId === ids.candles)!;
    expect(candles.dead).toBe(true);
    expect(candles.forecast!.next7.mid).toBeLessThan(0.5);
    const old = rep.rows.find((p) => p.productId === ids.oldstock)!;
    expect(old.dead).toBe(true);
    expect(rep.totals.deadCount).toBe(2);
    expect(rep.totals.deadStockValue).toBeCloseTo(35 * 12 + 10 * 40);
    expect(rep.forecastsAt).not.toBeNull();
  });

  it("suggests reorders from rules and forecasts", async () => {
    await withTenant(db, "org_a", (tx) =>
      saveReorderRule(tx, "org_a", "u_owner", { productId: ids.unga, branchId: branchA, minQty: 400, maxQty: 600, leadTimeDays: 2, coverDays: 14, supplier: "Mill Ltd" }),
    );
    const rep = await withTenant(db, "org_a", (tx) => buildPerformance(tx, branchA, 30));
    const unga = rep.rows.find((p) => p.productId === ids.unga)!;
    expect(unga.onHand).toBeLessThan(400);
    expect(unga.reorder).toMatchObject({ due: true, source: "rule", min: 400, max: 600, supplier: "Mill Ltd" });
    expect(unga.reorder.quantity).toBe(Math.ceil(600 - unga.onHand));
    expect(unga.reorder.estCost).toBe(unga.reorder.quantity * 180);
    expect(reorderList(rep)[0]!.productId).toBe(ids.unga);
  });

  it("keeps each shop's rules and forecasts private", async () => {
    const theirs = await withTenant(db, "org_b", (tx) => tx.select().from(reorderRules));
    expect(theirs).toHaveLength(0);
    const f = await withTenant(db, "org_b", (tx) => tx.select().from(demandForecasts));
    expect(f).toHaveLength(0);
    await expect(
      withTenant(db, "org_b", (tx) => saveReorderRule(tx, "org_a", "x", { productId: ids.unga, branchId: branchA, minQty: 1, maxQty: 2, leadTimeDays: 1, coverDays: 1 })),
    ).rejects.toThrow();
    const rep = await withTenant(db, "org_b", (tx) => buildPerformance(tx, branchB, 30));
    expect(rep.rows).toHaveLength(0);
  });

  it("only rebuilds stale forecasts", async () => {
    const before = await withTenant(db, "org_a", (tx) => tx.select().from(demandForecasts));
    await withTenant(db, "org_a", (tx) => performanceWithFreshForecasts(tx, "org_a", branchA, 30, { refresh: true }));
    const after = await withTenant(db, "org_a", (tx) => tx.select().from(demandForecasts));
    expect(after.map((f) => f.computedAt.getTime())).toEqual(before.map((f) => f.computedAt.getTime()));
  });
});
