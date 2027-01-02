import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { branches, customerPayments, customers, eq, payments, sales, schema, sql, withTenant } from "@tecler/db";
import { createRefund } from "@tecler/module-pos/till";
import { createProduct, recordMovement, stockLevels } from "@tecler/module-inventory/server";
import {
  applyCustomerPaymentOnAccount, createCustomer, createCustomerInvoice, customerBalance, customerStatement, isDuplicatePhone, listCustomerInvoices, listCustomerPayments,
  receivablesAgeing, recordCustomerPayment, voidCustomerPayment,
} from "../src/server";
import { customerInput } from "../src/index";

const migrationsFolder = fileURLToPath(new URL("../../../packages/db/migrations", import.meta.url));

let db: ReturnType<typeof drizzle<typeof schema>>;
let client: PGlite;
let branchId = "";
let sugar = "";
let hotel = "";
let inv1 = "";
let inv2 = "";
let pay2 = "";

const run = <T>(work: Parameters<typeof withTenant<T>>[2]) => withTenant(db, "org_a", work);

beforeAll(async () => {
  client = new PGlite();
  db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder });
  await db.execute(sql`insert into "organization"(id, name, slug) values ('org_a','Mama Njeri Duka','mama-njeri'), ('org_b','Other Shop','other')`);
  await client.exec(`
    grant usage on schema core, inventory, pos to tecler_app;
    grant select, insert, update, delete on all tables in schema public, core, inventory, pos to tecler_app;
    grant usage on all sequences in schema core, inventory, pos to tecler_app;
    set role tecler_app;
  `);
  await run(async (tx) => {
    const [b] = await tx.insert(branches).values({ orgId: "org_a", name: "Main" }).returning();
    branchId = b!.id;
    sugar = (await createProduct(tx, "org_a", { name: "Sugar 2kg", taxType: "B", unit: "pc", unitPrice: 349, costPrice: 300 })).id;
    await recordMovement(tx, { orgId: "org_a", branchId, productId: sugar, kind: "opening", quantity: 100 });
  });
});

describe("registering a customer", () => {
  it("says who already has the phone number, however it was typed", async () => {
    await run((tx) => createCustomer(tx, "org_a", { name: "Jane Wambui", phone: "0712 345 678" }));
    await expect(run((tx) => createCustomer(tx, "org_a", { name: "Copy", phone: "+254712345678" }))).rejects.toThrow("0712 345 678 is already registered to “Jane Wambui”");
    // Another shop can register the same person.
    await withTenant(db, "org_b", (tx) => createCustomer(tx, "org_b", { name: "Jane", phone: "0712345678" }));
  });

  it("recognises the database's own refusal", async () => {
    const e = await run((tx) => tx.insert(customers).values({ orgId: "org_a", name: "Race", phone: "254712345678" })).then(() => null, (e: unknown) => e);
    expect(isDuplicatePhone(e)).toBe(true);
    expect(isDuplicatePhone(new Error("customers_org_phone_uq"))).toBe(false);
  });

  it("gives each wrong field its own reason and treats blanks as not given", () => {
    const r = customerInput.safeParse({ name: "", phone: "12", email: "jane@", kraPin: "123", paymentTermsDays: 400 });
    expect(r.error?.issues.map((i) => i.message)).toEqual([
      "Enter the customer's name.", "Phone should look like 0712 345 678.", "That email address doesn't look right. Check it for typos.",
      "KRA PIN should look like A001234567Z.", "Days to pay must be a whole number from 0 to 365.",
    ]);
    expect(customerInput.parse({ name: "Ali", phone: " ", email: " ", kraPin: "" })).toMatchObject({ phone: null, email: null, kraPin: null });
    expect(customerInput.parse({ name: "Ali", email: " Ali@X.co ", kraPin: "a001234567z" })).toMatchObject({ email: "ali@x.co", kraPin: "A001234567Z" });
  });
});

describe("customer invoices, payments and what customers owe", () => {
  it("raises an invoice on credit as a sale on the customer's account", async () => {
    hotel = (await run((tx) => createCustomer(tx, "org_a", { name: "Amboseli Hotel", kraPin: "P051234567X", creditLimit: 10000, paymentTermsDays: 30 }, undefined, true))).id;
    const inv = await run((tx) => createCustomerInvoice(tx, "org_a", { branchId, customerId: hotel, lines: [{ productId: sugar, quantity: 10 }] }, undefined, "2026-11-01"));
    inv1 = inv.id;
    expect(Number(inv.total)).toBe(3490);
    expect(inv.dueDate).toBe("2026-12-01");
    expect(inv.number).toMatch(/^S-[0-9A-F]{8}$/);
    const [s] = await run((tx) => tx.select().from(sales).where(eq(sales.id, inv1)));
    expect(s).toMatchObject({ customerId: hotel, onAccount: "3490.00", buyerPin: "P051234567X", deviceId: "back-office", etimsStatus: "pending" });
    const pays = await run((tx) => tx.select().from(payments).where(eq(payments.saleId, inv1)));
    expect(pays.map((p) => p.method)).toEqual(["credit"]);
    expect((await run((tx) => stockLevels(tx, branchId))).get(sugar)).toBe(90);
  });

  it("keeps the customer within their credit limit", async () => {
    await expect(
      run((tx) => createCustomerInvoice(tx, "org_a", { branchId, customerId: hotel, lines: [{ productId: sugar, quantity: 20 }] }, undefined, "2026-11-20")),
    ).rejects.toThrow(/credit limit/);
    const inv = await run((tx) => createCustomerInvoice(tx, "org_a", { branchId, customerId: hotel, lines: [{ productId: sugar, quantity: 15, unitPrice: 340 }] }, undefined, "2026-11-20"));
    inv2 = inv.id;
    expect(Number(inv.total)).toBe(5100);
    expect(inv.dueDate).toBe("2026-12-20");
    expect(await run((tx) => customerBalance(tx, hotel))).toBe(8590);
  });

  it("settles the oldest invoice first and ages the rest", async () => {
    await expect(run((tx) => recordCustomerPayment(tx, "org_a", { customerId: hotel, receivedOn: "2026-12-02", method: "mpesa", amount: 4000 }))).rejects.toThrow(/M-Pesa code/);
    const p = await run((tx) => recordCustomerPayment(tx, "org_a", { customerId: hotel, receivedOn: "2026-12-02", method: "mpesa", reference: "sl12xyz", amount: 4000 }));
    expect(p.number).toBe("RCT-00001");
    expect(p.allocated).toBe(4000);
    const open = await run((tx) => listCustomerInvoices(tx, { customerId: hotel, openOnly: true }));
    expect(open.map((i) => i.id)).toEqual([inv2]);
    expect(Number(open[0]!.paidOnAccount)).toBe(510);

    const a = (await run((tx) => receivablesAgeing(tx, "2026-12-25"))).find((r) => r.customerId === hotel)!;
    expect(a).toMatchObject({ notDue: 0, days1to30: 4590, credits: 0, balance: 4590, creditLimit: 10000 });
  });

  it("keeps an overpayment on account and reverses a voided payment", async () => {
    const p = await run((tx) => recordCustomerPayment(tx, "org_a", { customerId: hotel, receivedOn: "2026-12-10", method: "bank", reference: "FT99", amount: 5000 }));
    pay2 = p.id;
    expect(p.onAccount).toBe(410);
    expect(await run((tx) => customerBalance(tx, hotel))).toBe(-410);
    await expect(
      run((tx) => recordCustomerPayment(tx, "org_a", { customerId: hotel, receivedOn: "2026-12-10", method: "cash", amount: 10, allocations: [{ saleId: inv2, amount: 10 }] })),
    ).rejects.toThrow(/not open/);

    await run((tx) => voidCustomerPayment(tx, pay2));
    expect(await run((tx) => customerBalance(tx, hotel))).toBe(4590);
    const [v] = await run((tx) => tx.select().from(customerPayments).where(eq(customerPayments.id, pay2)));
    expect(v!.status).toBe("void");
  });

  it("applies money on account to a later invoice", async () => {
    const p = await run((tx) => recordCustomerPayment(tx, "org_a", { customerId: hotel, receivedOn: "2026-12-12", method: "cash", amount: 5000 }));
    expect(p.onAccount).toBe(410);
    await run((tx) => createCustomerInvoice(tx, "org_a", { branchId, customerId: hotel, lines: [{ productId: sugar, quantity: 1 }] }, undefined, "2026-12-12"));
    expect(await run((tx) => applyCustomerPaymentOnAccount(tx, "org_a", p.id))).toEqual({ allocated: 349, onAccount: 61 });
    expect(await run((tx) => customerBalance(tx, hotel))).toBe(-61);
  });

  it("prints a statement whose closing balance matches the ageing", async () => {
    const st = await run((tx) => customerStatement(tx, hotel, { from: "2000-01-01", to: "2099-12-31" }));
    expect(st.opening).toBe(0);
    expect(st.entries.filter((e) => e.kind === "invoice")).toHaveLength(3);
    expect(st.entries.filter((e) => e.kind === "payment").map((e) => e.number)).toEqual(["RCT-00001", "RCT-00003"]);
    expect(st.closing).toBe(-61);
    expect(st.ageing!.balance).toBe(-61);
  });

  it("takes returned goods off what the customer owes, and frees money already paid for them", async () => {
    const cafe = (await run((tx) => createCustomer(tx, "org_a", { name: "Java Corner", creditLimit: 10000 }, undefined, true))).id;
    const inv = await run((tx) => createCustomerInvoice(tx, "org_a", { branchId, customerId: cafe, lines: [{ productId: sugar, quantity: 10, unitPrice: 100 }] }));
    const giveBack = (quantity: number, refundMax = 1e9) => run((tx) => createRefund(tx, "org_a", { saleId: inv.id, lines: [{ lineNo: 1, quantity }], reason: "Torn bags" }, { userId: "u", refundMax }));
    const stock = async () => (await run((tx) => stockLevels(tx, branchId))).get(sugar)!;
    const start = await stock();

    await expect(giveBack(2, 100)).rejects.toThrow("over your limit");
    expect((await giveBack(2)).account).toEqual({ customerName: "Java Corner", stillOwed: 800, freed: 0 });
    expect(await stock()).toBe(start + 2);
    expect(await run((tx) => customerBalance(tx, cafe))).toBe(800);

    const p1 = await run((tx) => recordCustomerPayment(tx, "org_a", { customerId: cafe, receivedOn: "2027-01-02", method: "cash", amount: 300 }));
    const p2 = await run((tx) => recordCustomerPayment(tx, "org_a", { customerId: cafe, receivedOn: "2027-01-03", method: "cash", amount: 400 }));
    // 100 still owed and 300 comes back: 200 of the newest payment is free again.
    expect((await giveBack(3)).account).toEqual({ customerName: "Java Corner", stillOwed: 0, freed: 200 });
    expect(await run((tx) => customerBalance(tx, cafe))).toBe(-200);
    const pays = await run((tx) => listCustomerPayments(tx, { customerId: cafe }));
    expect(Object.fromEntries(pays.map((p) => [p.id, Number(p.allocated)]))).toEqual({ [p1.id]: 300, [p2.id]: 200 });
    await expect(giveBack(6)).rejects.toThrow("Only 5");

    const [row] = await run((tx) => listCustomerInvoices(tx, { customerId: cafe }));
    expect(row).toMatchObject({ onAccount: "1000.00", paidOnAccount: "1000.00", credited: "500.00" });
    const st = await run((tx) => customerStatement(tx, cafe, { from: "2000-01-01", to: "2099-12-31" }));
    expect(st.entries.filter((e) => e.kind === "credit").map((e) => [e.amount, e.detail])).toEqual([[-200, `Goods returned from ${inv.number}`], [-300, `Goods returned from ${inv.number}`]]);
    expect(st.closing).toBe(-200);
    expect(st.ageing!.balance).toBe(-200);

    // The freed money pays the next invoice, and voiding a payment still adds up.
    await run((tx) => createCustomerInvoice(tx, "org_a", { branchId, customerId: cafe, lines: [{ productId: sugar, quantity: 2, unitPrice: 100 }] }));
    expect(await run((tx) => applyCustomerPaymentOnAccount(tx, "org_a", p2.id))).toEqual({ allocated: 200, onAccount: 0 });
    await run((tx) => voidCustomerPayment(tx, p2.id));
    expect(await run((tx) => customerBalance(tx, cafe))).toBe(400);
  });

  it("keeps customer payments inside their own shop", async () => {
    const seen = await withTenant(db, "org_b", (tx) => tx.select().from(customerPayments));
    expect(seen).toEqual([]);
  });
});
