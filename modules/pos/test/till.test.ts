import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { branches, schema, sql, withTenant } from "@tecler/db";
import { createProduct, recordMovement, stockLevels } from "@tecler/module-inventory/server";
import { recordSale } from "../src/server";
import { closeShift, createRefund, currentShift, listShifts, openShift, refundableLines } from "../src/till";

const migrationsFolder = fileURLToPath(new URL("../../../packages/db/migrations", import.meta.url));

let db: ReturnType<typeof drizzle<typeof schema>>;
let client: PGlite;
let branch = "";
let soda = "";
let bread = "";
const ORG = "org_till";

beforeAll(async () => {
  client = new PGlite();
  db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder });
  await db.execute(sql`insert into "organization"(id, name, slug) values (${ORG}, 'Kilimani Mini-mart', 'kilimani')`);
  await db.execute(sql`insert into "user"(id, name, email, email_verified, created_at, updated_at) values
    ('u_wanjiku', 'Wanjiku', 'wanjiku@example.com', true, now(), now()),
    ('u_otieno', 'Otieno', 'otieno@example.com', true, now(), now())`);
  await client.exec(`
    create role tecler_app;
    grant usage on schema core, inventory, pos to tecler_app;
    grant select, insert, update, delete on all tables in schema public, core, inventory, pos to tecler_app;
    grant usage on all sequences in schema core, inventory, pos to tecler_app;
    set role tecler_app;
  `);
  await withTenant(db, ORG, async (tx) => {
    const [b] = await tx.insert(branches).values({ orgId: ORG, name: "Main" }).returning();
    branch = b!.id;
    soda = (await createProduct(tx, ORG, { name: "Soda 500ml", taxType: "B", unit: "pc", unitPrice: 70 })).id;
    bread = (await createProduct(tx, ORG, { name: "White bread 400g", taxType: "C", unit: "pc", unitPrice: 70 })).id;
    await recordMovement(tx, { orgId: ORG, branchId: branch, productId: soda, kind: "opening", quantity: 50 });
    await recordMovement(tx, { orgId: ORG, branchId: branch, productId: bread, kind: "opening", quantity: 20 });
  });
});

const tx = <T>(work: Parameters<typeof withTenant<T>>[2]) => withTenant(db, ORG, work);

function sale(id: string, soldAt: string, payments: { method: "cash" | "mpesa" | "card"; amount: number; providerRef?: string }[], qty = 2) {
  return {
    id, branchId: branch, soldAt,
    lines: [
      { productId: soda, itemCode: "", classCode: "", name: "Soda 500ml", unitPrice: 70, quantity: qty, taxType: "B" as const },
      { productId: bread, itemCode: "", classCode: "", name: "White bread 400g", unitPrice: 70, quantity: 1, taxType: "C" as const },
    ],
    payments,
  };
}

describe("shifts", () => {
  let shiftId = "";

  it("opens one shift per cashier and branch, with a Z number", async () => {
    const s = await tx((t) => openShift(t, ORG, "u_wanjiku", { branchId: branch, openingFloat: 2000, deviceId: "till-1" }));
    expect(s).toMatchObject({ number: "Z-00001", status: "open", openingFloat: 2000, cashierName: "Wanjiku", expectedCash: 2000 });
    shiftId = s.id;
    const again = await tx((t) => openShift(t, ORG, "u_wanjiku", { branchId: branch, openingFloat: 500 }));
    expect(again.id).toBe(shiftId);
  });

  it("adds the cashier's sales and refunds to the shift, by method", async () => {
    const opened = (await tx((t) => currentShift(t, "u_wanjiku", branch)))!.openedAt;
    const at = new Date(opened.getTime() + 1).toISOString();
    await tx((t) => recordSale(t, ORG, "till-1", sale("11111111-1111-4111-8111-111111111111", at, [{ method: "cash", amount: 210 }]), "u_wanjiku"));
    await tx((t) => recordSale(t, ORG, "till-1", sale("22222222-2222-4222-8222-222222222222", at, [{ method: "mpesa", amount: 100, providerRef: "TLK1" }, { method: "cash", amount: 110 }]), "u_wanjiku"));
    // Someone else's sale doesn't count.
    await tx((t) => recordSale(t, ORG, "till-2", sale("33333333-3333-4333-8333-333333333333", at, [{ method: "cash", amount: 210 }]), "u_otieno"));

    const s = (await tx((t) => currentShift(t, "u_wanjiku", branch)))!;
    expect(s.totals).toMatchObject({ salesCount: 2, salesTotal: 420, byMethod: { cash: 320, mpesa: 100, card: 0, credit: 0 } });
    expect(s.expectedCash).toBe(2320);
  });

  it("refuses to let another cashier close it", async () => {
    await expect(tx((t) => closeShift(t, "u_otieno", { shiftId, countedCash: 2300 }))).rejects.toThrow("your own shift");
  });

  it("closes with the cash counted and keeps the Z-report", async () => {
    const z = await tx((t) => closeShift(t, "u_wanjiku", { shiftId, countedCash: 2300, note: "Short by 20, coins" }));
    expect(z).toMatchObject({ status: "closed", expectedCash: 2320, countedCash: 2300, cashVariance: -20, closedByName: "Wanjiku" });
    expect(z.totals.byMethod.cash).toBe(320);
    await expect(tx((t) => closeShift(t, "u_wanjiku", { shiftId, countedCash: 2300 }))).rejects.toThrow("already closed");
    expect(await tx((t) => currentShift(t, "u_wanjiku", branch))).toBeNull();
    const list = await tx((t) => listShifts(t, { branchIds: [branch] }));
    expect(list[0]).toMatchObject({ number: "Z-00001", cashVariance: -20 });
  });
});

describe("refunds", () => {
  const saleId = "44444444-4444-4444-8444-444444444444";

  it("refunds part of a sale, puts stock back and records a credit note", async () => {
    await tx((t) => recordSale(t, ORG, "till-1", sale(saleId, "2026-12-15T08:00:00Z", [{ method: "cash", amount: 350 }], 4), "u_wanjiku"));
    const before = (await tx((t) => stockLevels(t, branch))).get(soda)!;
    const r = await tx((t) => createRefund(t, ORG, { saleId, lines: [{ lineNo: 1, quantity: 1 }], method: "cash", reason: "Bottle was flat" }, { userId: "u_otieno", refundMax: 50_000 }));
    expect(r.total).toBe(70);
    expect((await tx((t) => stockLevels(t, branch))).get(soda)).toBe(before + 1);
    const left = await tx((t) => refundableLines(t, saleId));
    expect(left.map((l) => [l.name, l.refunded, l.left])).toEqual([["Soda 500ml", 1, 3], ["White bread 400g", 0, 1]]);
  });

  it("won't refund more than is left on the sale", async () => {
    await expect(tx((t) => createRefund(t, ORG, { saleId, lines: [{ lineNo: 1, quantity: 4 }], method: "cash", reason: "Changed mind" }, { userId: "u_otieno", refundMax: 50_000 })))
      .rejects.toThrow("Only 3 of Soda 500ml");
  });

  it("checks the person's refund limit and asks for a reference on M-Pesa refunds", async () => {
    await expect(tx((t) => createRefund(t, ORG, { saleId, lines: [{ lineNo: 1, quantity: 3 }], method: "cash", reason: "Wrong flavour" }, { userId: "u_wanjiku", refundMax: 100 })))
      .rejects.toThrow("over your limit");
    await expect(tx((t) => createRefund(t, ORG, { saleId, lines: [{ lineNo: 2, quantity: 1 }], method: "mpesa", reason: "Stale bread" }, { userId: "u_otieno", refundMax: 50_000 })))
      .rejects.toThrow("M-Pesa code");
  });

  it("won't refund a refund", async () => {
    const [cn] = await tx((t) => t.execute(sql`select id from pos.sales where original_sale_id = ${saleId}`)).then((r) => ((r as { rows?: { id: string }[] }).rows ?? (r as unknown as { id: string }[])));
    await expect(tx((t) => createRefund(t, ORG, { saleId: cn!.id, lines: [{ lineNo: 1, quantity: 1 }], method: "cash", reason: "Testing" }, { userId: "u_otieno", refundMax: 50_000 })))
      .rejects.toThrow("Only a completed sale");
  });
});
