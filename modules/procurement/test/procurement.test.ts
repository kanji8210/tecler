import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { branches, products, schema, sql, staffCharges, stockMovements, supplierBills, supplierPayments, suppliers, withTenant, eq } from "@tecler/db";
import { createAdjustment, createProduct, listStaffCharges, lossSummary, recordMovement, stockLevels, updateStaffCharge } from "@tecler/module-inventory/server";
import {
  applyPaymentOnAccount, createPurchaseOrder, createSupplier, createSupplierBill, createSupplierReturn, getPurchaseOrder, getSupplierBill,
  listSuppliers, listUnbilledReceipts, payablesAgeing, receiveGoods, recordSupplierPayment, settleSupplierReturn, supplierStatement,
  voidSupplierBill, voidSupplierPayment,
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

describe("supplier bills, payments and what the shop owes", () => {
  let kapa = "";
  let grn1 = "";
  let grn2 = "";
  let bill1 = "";
  let bill2 = "";
  let pay2 = "";
  let pay3 = "";
  const ageingFor = async (asOf: string) => (await run((tx) => payablesAgeing(tx, asOf))).find((r) => r.supplierId === kapa)!;

  it("matches a supplier invoice to its deliveries and sets the due date from the terms", async () => {
    kapa = (await run((tx) => createSupplier(tx, "org_a", { name: "Kapa Oil Refineries", paymentTermsDays: 30 }))).id;
    grn1 = (await run((tx) => receiveGoods(tx, "org_a", { branchId, supplierId: kapa, lines: [{ productId: sugar, quantity: 5, unitCost: 300 }] }))).id;
    grn2 = (await run((tx) => receiveGoods(tx, "org_a", { branchId, supplierId: kapa, lines: [{ productId: milk, quantity: 10, unitCost: 50 }] }))).id;
    expect((await run((tx) => listUnbilledReceipts(tx, kapa))).length).toBe(2);

    const b = await run((tx) =>
      createSupplierBill(tx, "org_a", { branchId, supplierId: kapa, supplierInvoiceNo: "KP-1001", invoiceDate: "2026-10-01", total: 2000, vatAmount: 80, receiptIds: [grn1, grn2] }),
    );
    bill1 = b.id;
    expect(b.number).toBe("BILL-00001");
    expect(b.dueDate).toBe("2026-10-31");
    expect(b.variance).toBe(0);
    expect(await run((tx) => listUnbilledReceipts(tx, kapa))).toEqual([]);
    const full = await run((tx) => getSupplierBill(tx, bill1));
    expect(full!.receipts.map((r) => r.id).sort()).toEqual([grn1, grn2].sort());
  });

  it("stops the same invoice or delivery being billed twice", async () => {
    await expect(
      run((tx) => createSupplierBill(tx, "org_a", { branchId, supplierId: kapa, supplierInvoiceNo: "KP-1001", invoiceDate: "2026-10-02", total: 10 })),
    ).rejects.toThrow(/already entered as BILL-00001/);
    await expect(
      run((tx) => createSupplierBill(tx, "org_a", { branchId, supplierId: kapa, supplierInvoiceNo: "KP-1002", invoiceDate: "2026-10-02", total: 10, receiptIds: [grn1] })),
    ).rejects.toThrow(/already on another bill/);
    await expect(
      run((tx) => createSupplierBill(tx, "org_a", { branchId, supplierId, supplierInvoiceNo: "X-1", invoiceDate: "2026-10-02", total: 10, receiptIds: [grn2] })),
    ).rejects.toThrow(/another supplier/);
  });

  it("pays the oldest bill first and ages what is still owed", async () => {
    const b2 = await run((tx) => createSupplierBill(tx, "org_a", { branchId, supplierId: kapa, supplierInvoiceNo: "KP-1050", invoiceDate: "2026-12-01", total: 1000 }));
    bill2 = b2.id;
    expect(b2.variance).toBeNull();

    await expect(run((tx) => recordSupplierPayment(tx, "org_a", { supplierId: kapa, paidOn: "2026-11-01", method: "mpesa", amount: 1500 }))).rejects.toThrow(/M-Pesa code/);
    const p1 = await run((tx) => recordSupplierPayment(tx, "org_a", { supplierId: kapa, paidOn: "2026-11-01", method: "mpesa", reference: "sk81abc123", amount: 1500 }));
    expect(p1.number).toBe("PAY-00001");
    expect(p1.reference).toBe("SK81ABC123");
    expect(p1.allocated).toBe(1500);
    const [b1] = await run((tx) => tx.select().from(supplierBills).where(eq(supplierBills.id, bill1)));
    expect(b1!.status).toBe("part_paid");

    const a = await ageingFor("2026-12-15");
    expect(a).toMatchObject({ notDue: 1000, days31to60: 500, days1to30: 0, credits: 0, balance: 1500, unbilled: 0 });
  });

  it("counts a credited return against the balance", async () => {
    const r = await run((tx) => createSupplierReturn(tx, "org_a", { branchId, supplierId: kapa, receiptId: grn2, reason: "damaged", lines: [{ productId: milk, quantity: 1, unitCost: 50 }] }));
    await run((tx) => settleSupplierReturn(tx, r.id, "credited", "CN-9"));
    const a = await ageingFor("2026-12-15");
    expect(a.credits).toBe(-50);
    expect(a.balance).toBe(1450);
  });

  it("checks amounts placed on chosen bills", async () => {
    await expect(
      run((tx) => recordSupplierPayment(tx, "org_a", { supplierId: kapa, paidOn: "2026-12-05", method: "cash", amount: 2000, allocations: [{ billId: bill2, amount: 1200 }] })),
    ).rejects.toThrow(/still owed/);
    await expect(
      run((tx) => recordSupplierPayment(tx, "org_a", { supplierId: kapa, paidOn: "2026-12-05", method: "cash", amount: 100, allocations: [{ billId: bill2, amount: 200 }] })),
    ).rejects.toThrow(/more than the payment/);
  });

  it("keeps overpayments on account and reverses a voided payment", async () => {
    const p2 = await run((tx) => recordSupplierPayment(tx, "org_a", { supplierId: kapa, paidOn: "2026-12-05", method: "bank", reference: "FT2612", amount: 2000 }));
    pay2 = p2.id;
    expect(p2.allocated).toBe(1500);
    expect(p2.onAccount).toBe(500);
    expect((await ageingFor("2026-12-15")).balance).toBe(-550);
    await expect(run((tx) => voidSupplierBill(tx, bill2))).rejects.toThrow(/payments on this bill/);

    await run((tx) => voidSupplierPayment(tx, pay2));
    const bills = await run((tx) => tx.select().from(supplierBills).where(eq(supplierBills.supplierId, kapa)));
    expect(bills.find((b) => b.id === bill1)).toMatchObject({ status: "part_paid", paidAmount: "1500.00" });
    expect(bills.find((b) => b.id === bill2)).toMatchObject({ status: "open", paidAmount: "0.00" });
    expect((await ageingFor("2026-12-15")).balance).toBe(1450);
  });

  it("applies money on account to a later bill", async () => {
    const p3 = await run((tx) => recordSupplierPayment(tx, "org_a", { supplierId: kapa, paidOn: "2026-12-12", method: "cheque", reference: "000123", amount: 3000 }));
    pay3 = p3.id;
    expect(p3.onAccount).toBe(1500);
    await run((tx) => createSupplierBill(tx, "org_a", { branchId, supplierId: kapa, supplierInvoiceNo: "KP-1077", invoiceDate: "2026-12-10", total: 1000 }));
    const applied = await run((tx) => applyPaymentOnAccount(tx, "org_a", pay3));
    expect(applied).toEqual({ allocated: 1000, onAccount: 500 });
    const open = await run((tx) => tx.select().from(supplierBills).where(eq(supplierBills.supplierId, kapa)));
    expect(open.every((b) => b.status === "paid")).toBe(true);
  });

  it("prints a statement whose closing balance matches the ageing", async () => {
    const st = await run((tx) => supplierStatement(tx, kapa, { from: "2026-10-01", to: "2099-12-31" }));
    expect(st.opening).toBe(0);
    expect(st.entries.map((e) => e.number)).toEqual(["BILL-00001", "PAY-00001", "BILL-00002", "BILL-00003", "PAY-00003", "RTS-00002"].filter((n) => st.entries.some((e) => e.number === n)));
    expect(st.entries.find((e) => e.number === "PAY-00002")).toBeUndefined();
    expect(st.closing).toBe(-550);
    expect(st.ageing!.balance).toBe(-550);
    const later = await run((tx) => supplierStatement(tx, kapa, { from: "2026-12-11", to: "2099-12-31" }));
    expect(later.opening).toBe(round(2000 - 1500 + 1000 + 1000));
    const sup = (await run((tx) => listSuppliers(tx))).find((s) => s.id === kapa)!;
    expect(Number(sup.owed)).toBe(-550);
  });

  it("keeps bills and payments inside their own shop", async () => {
    const seen = await withTenant(db, "org_b", async (tx) => [await tx.select().from(supplierBills), await tx.select().from(supplierPayments)]);
    expect(seen.flat()).toEqual([]);
  });
});

const round = (n: number) => Math.round(n * 100) / 100;
