import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { branches, products, schema, sql, staffCharges, stockMovements, suppliers, withTenant, eq } from "@tecler/db";
import { createAdjustment, createProduct, listStaffCharges, lossSummary, recordMovement, stockLevels, updateStaffCharge } from "@tecler/module-inventory/server";
import {
  createPurchaseOrder, createSupplier, createSupplierReturn, getPurchaseOrder, listSuppliers, receiveGoods, settleSupplierReturn,
} from "../src/server";

const migrationsFolder = fileURLToPath(new URL("../../../packages/db/migrations", import.meta.url));

let db: ReturnType<typeof drizzle<typeof schema>>;
let client: PGlite;
let branchId = "";
let sugar = "";
let milk = "";
let supplierId = "";

const run = <T>(work: Parameters<typeof withTenant<T>>[2]) => withTenant(db, "org_a", work);

beforeAll(async () => {
  client = new PGlite();
  db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder });
  await db.execute(sql`insert into "organization"(id, name, slug) values ('org_a','Mama Njeri Duka','mama-njeri'), ('org_b','Other Shop','other')`);
  await db.execute(sql`insert into "user"(id, name, email, email_verified, created_at, updated_at) values ('u_clerk','Wanjiku','w@example.com', true, now(), now())`);
  await client.exec(`
    create role tecler_app;
    grant usage on schema core, inventory, pos to tecler_app;
    grant select, insert, update, delete on all tables in schema public, core, inventory, pos to tecler_app;
    grant usage on all sequences in schema core, inventory, pos to tecler_app;
    set role tecler_app;
  `);
  await run(async (tx) => {
    const [b] = await tx.insert(branches).values({ orgId: "org_a", name: "Main" }).returning();
    branchId = b!.id;
    sugar = (await createProduct(tx, "org_a", { name: "Sugar 2kg", taxType: "B", unit: "pc", unitPrice: 349, costPrice: 300 })).id;
    milk = (await createProduct(tx, "org_a", { name: "Milk 500ml", taxType: "A", unit: "pc", unitPrice: 65, costPrice: 50 })).id;
    await recordMovement(tx, { orgId: "org_a", branchId, productId: milk, kind: "opening", quantity: 20 });
  });
});

describe("suppliers and purchasing", () => {
  it("registers a supplier and validates the KRA PIN", async () => {
    const s = await run((tx) => createSupplier(tx, "org_a", { name: "Bidco Distributors", phone: "0712345678", kraPin: "p051234567x", paymentTermsDays: 30 }));
    supplierId = s.id;
    expect(s.kraPin).toBe("P051234567X");
    await expect(run((tx) => createSupplier(tx, "org_a", { name: "Bad PIN Ltd", kraPin: "12345" }))).rejects.toThrow(/KRA PIN/);
  });

  it("numbers purchase orders and receives them in two deliveries", async () => {
    const po = await run((tx) =>
      createPurchaseOrder(tx, "org_a", { branchId, supplierId, lines: [{ productId: sugar, quantity: 10, unitCost: 290 }, { productId: milk, quantity: 24, unitCost: 48 }] }),
    );
    expect(po.number).toBe("PO-00001");
    expect(Number(po.total)).toBe(10 * 290 + 24 * 48);

    const g1 = await run((tx) => receiveGoods(tx, "org_a", { branchId, supplierId, poId: po.id, supplierInvoiceNo: "INV-77", lines: [{ productId: sugar, quantity: 10, unitCost: 290 }] }));
    expect(g1.number).toBe("GRN-00001");
    let full = await run((tx) => getPurchaseOrder(tx, po.id));
    expect(full!.status).toBe("partly_received");

    await run((tx) => receiveGoods(tx, "org_a", { branchId, supplierId, poId: po.id, lines: [{ productId: milk, quantity: 24, unitCost: 48 }] }));
    full = await run((tx) => getPurchaseOrder(tx, po.id));
    expect(full!.status).toBe("received");

    const levels = await run((tx) => stockLevels(tx, branchId));
    expect(levels.get(sugar)).toBe(10);
    expect(levels.get(milk)).toBe(44);
    const [p] = await run((tx) => tx.select().from(products).where(eq(products.id, sugar)));
    expect(Number(p!.costPrice)).toBe(290);
  });

  it("returns goods to the supplier, takes them out of stock and waits for a credit", async () => {
    const r = await run((tx) => createSupplierReturn(tx, "org_a", { branchId, supplierId, reason: "damaged", lines: [{ productId: milk, quantity: 4 }] }));
    expect(r.number).toBe("RTS-00001");
    expect(Number(r.total)).toBe(4 * 48);
    expect((await run((tx) => stockLevels(tx, branchId))).get(milk)).toBe(40);
    const [s] = await run((tx) => listSuppliers(tx));
    expect(Number(s!.awaitingCredit)).toBe(192);

    await run((tx) => settleSupplierReturn(tx, r.id, "credited", "CN-0042"));
    await expect(run((tx) => settleSupplierReturn(tx, r.id, "credited"))).rejects.toThrow(/already settled/);
  });

  it("refuses to return more than is in stock", async () => {
    await expect(run((tx) => createSupplierReturn(tx, "org_a", { branchId, supplierId, reason: "expired", lines: [{ productId: sugar, quantity: 99 }] }))).rejects.toThrow(/Only 10/);
  });
});

describe("spoilage, breakages and staff charges", () => {
  it("writes off spoilt milk at cost", async () => {
    const a = await run((tx) => createAdjustment(tx, "org_a", { branchId, reason: "spoilage", lines: [{ productId: milk, quantity: 5 }] }, "u_clerk"));
    expect(a.number).toBe("ADJ-00001");
    expect(a.totalCost).toBe(-240);
    expect(a.chargeId).toBeNull();
    expect((await run((tx) => stockLevels(tx, branchId))).get(milk)).toBe(35);
    const mv = await run((tx) => tx.select().from(stockMovements).where(eq(stockMovements.referenceId, a.id)));
    expect(mv[0]!.kind).toBe("disposal");
  });

  it("charges a breakage to the staff member at selling price, then settles it", async () => {
    const a = await run((tx) =>
      createAdjustment(tx, "org_a", { branchId, reason: "breakage", note: "Dropped a carton", lines: [{ productId: sugar, quantity: 2 }], chargeTo: { userId: "u_clerk", basis: "price" } }),
    );
    const [c] = await run((tx) => tx.select().from(staffCharges).where(eq(staffCharges.id, a.chargeId!)));
    expect(Number(c!.amount)).toBe(698);
    expect(c!.status).toBe("open");

    await run((tx) => updateStaffCharge(tx, c!.id, { staffResponse: "Shelf was loose" }, "owner"));
    const settled = await run((tx) => updateStaffCharge(tx, c!.id, { status: "deducted" }, "owner"));
    expect(settled!.status).toBe("deducted");
    expect(settled!.settledAt).not.toBeNull();
    const open = await run((tx) => listStaffCharges(tx, { status: "open" }));
    expect(open).toHaveLength(0);
  });

  it("won't charge staff for found stock", async () => {
    await expect(
      run((tx) => createAdjustment(tx, "org_a", { branchId, reason: "found", lines: [{ productId: sugar, quantity: 1 }], chargeTo: { userId: "u_clerk", basis: "cost" } })),
    ).rejects.toThrow(/Only losses/);
  });

  it("sums losses by reason", async () => {
    const s = await run((tx) => lossSummary(tx, 30));
    expect(Object.fromEntries(s.map((x) => [x.reason, x.value]))).toEqual({ spoilage: 240, breakage: 580 });
  });
});

describe("row-level security", () => {
  it("hides one shop's suppliers and charges from another", async () => {
    const seen = await withTenant(db, "org_b", async (tx) => [await tx.select().from(suppliers), await tx.select().from(staffCharges)]);
    expect(seen.flat()).toHaveLength(0);
  });

  it("keeps document numbers separate per shop", async () => {
    const other = await withTenant(db, "org_b", async (tx) => {
      const [b] = await tx.insert(branches).values({ orgId: "org_b", name: "Main" }).returning();
      const s = await createSupplier(tx, "org_b", { name: "Brookside" });
      const p = await createProduct(tx, "org_b", { name: "Yoghurt", taxType: "B", unit: "pc", unitPrice: 90 });
      return createPurchaseOrder(tx, "org_b", { branchId: b!.id, supplierId: s.id, lines: [{ productId: p.id, quantity: 1, unitCost: 70 }] });
    });
    expect(other.number).toBe("PO-00001");
  });
});
