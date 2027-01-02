import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { branches, customers, schema, sql, withTenant } from "@tecler/db";
import { createProduct, recordMovement, stockLevels } from "@tecler/module-inventory/server";
import { recordSale } from "../src/server";
import { createRefund } from "../src/till";
import { addDeliveryPhoto, closeDelivery, closeRest, createDelivery, failDelivery, getDelivery, listDeliveries, saleToDeliver, sendDelivery, stillToSend } from "../src/deliveries";

const migrationsFolder = fileURLToPath(new URL("../../../packages/db/migrations", import.meta.url));
const ORG = "org_dn";
const SALE = "11111111-1111-4111-8111-111111111111";
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==";
let db: ReturnType<typeof drizzle<typeof schema>>;
let branch = "";
let soda = "";
let bread = "";
const tx = <T>(work: Parameters<typeof withTenant<T>>[2]) => withTenant(db, ORG, work);
const by = () => ({ branchIds: [branch] });
const to = { deliverTo: "Amboseli Hotel", address: "Ngong Road", deliverOn: "2027-01-04" };
const stock = async () => { const s = await tx((t) => stockLevels(t, branch)); return [s.get(soda), s.get(bread)]; };
const make = (lines: { lineNo: number; quantity: number }[]) => tx((t) => createDelivery(t, ORG, { saleId: SALE, ...to, lines }, by()));
const close = (noteId: string, lines: { lineNo: number; quantity: number }[], more = {}) => tx((t) => closeDelivery(t, ORG, { noteId, receivedBy: "Grace", lines, ...more }, by()));

beforeAll(async () => {
  const client = new PGlite();
  db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder });
  await db.execute(sql`insert into "organization"(id, name, slug) values (${ORG}, 'Kilimani', 'kilimani'), ('org_other', 'Other', 'other')`);
  await client.exec(`
    grant usage on schema core, inventory, pos to tecler_app;
    grant select, insert, update, delete on all tables in schema public, core, inventory, pos to tecler_app;
    set role tecler_app;`);
  await tx(async (t) => {
    branch = (await t.insert(branches).values({ orgId: ORG, name: "Main" }).returning())[0]!.id;
    soda = (await createProduct(t, ORG, { name: "Soda", taxType: "B", unit: "crate", unitPrice: 100 })).id;
    bread = (await createProduct(t, ORG, { name: "Bread", taxType: "C", unit: "pc", unitPrice: 50 })).id;
    for (const productId of [soda, bread]) await recordMovement(t, { orgId: ORG, branchId: branch, productId, kind: "opening", quantity: 50 });
    await t.insert(customers).values({ orgId: ORG, name: "Amboseli Hotel", phone: "254712345678", kraPin: "P051234567X", address: "Ngong Road" });
    await recordSale(t, ORG, "till", {
      id: SALE, branchId: branch, soldAt: "2027-01-02T08:00:00Z", buyerPin: "P051234567X",
      lines: [
        { productId: soda, itemCode: "", classCode: "", name: "Soda", unitPrice: 100, quantity: 10, taxType: "B" },
        { productId: bread, itemCode: "", classCode: "", name: "Bread", unitPrice: 50, quantity: 4, taxType: "C" },
      ],
      payments: [{ method: "cash", amount: 1200 }],
    });
  });
});

describe("delivery notes", () => {
  let first = "";
  it("starts from the sale with the customer's details", async () => {
    expect(await tx((t) => saleToDeliver(t, SALE, [branch]))).toMatchObject({ to: { name: "Amboseli Hotel", phone: "0712345678", address: "Ngong Road" }, lines: [{ left: 10 }, { left: 4 }] });
    expect(await tx((t) => saleToDeliver(t, SALE, []))).toBeNull();
  });

  it("splits a sale over two notes, never sends more than was sold, and leaves stock alone", async () => {
    expect(await stock()).toEqual([40, 46]);
    const a = await make([{ lineNo: 1, quantity: 6 }, { lineNo: 2, quantity: 0 }]);
    first = a.id;
    expect(a).toMatchObject({ number: "DN-00001", status: "preparing" });
    await expect(make([{ lineNo: 1, quantity: 5 }])).rejects.toThrow("Only 4 of Soda can still go out.");
    await expect(make([{ lineNo: 1, quantity: 0 }])).rejects.toThrow("at least one item");
    await expect(tx((t) => createDelivery(t, ORG, { saleId: SALE, ...to, lines: [{ lineNo: 1, quantity: 1 }] }, { branchIds: [] }))).rejects.toThrow("doesn't exist");
    expect(await stock()).toEqual([40, 46]);
    expect(await tx((t) => stillToSend(t, [branch]))).toMatchObject([{ saleId: SALE, lines: [{ name: "Soda", left: 4 }, { name: "Bread", left: 4 }] }]);
  });

  it("needs a driver to leave and a reason when the customer keeps less", async () => {
    await expect(close(first, [{ lineNo: 1, quantity: 6 }])).rejects.toThrow("Send the goods out first");
    await expect(tx((t) => sendDelivery(t, first, {}, by()))).rejects.toThrow("who is taking the goods");
    expect(await tx((t) => sendDelivery(t, first, { driver: "Kamau", vehicle: "KDA 123A" }, by()))).toMatchObject({ status: "on_the_way", driver: "Kamau" });
    await expect(close(first, [{ lineNo: 1, quantity: 7 }])).rejects.toThrow("Only 6 of Soda went out");
    await expect(close(first, [{ lineNo: 1, quantity: 5 }])).rejects.toThrow("Say why");
    await expect(close(first, [{ lineNo: 1, quantity: 0 }])).rejects.toThrow("Not delivered");
    await expect(close(first, [{ lineNo: 1, quantity: 6 }], { signature: "data:image/svg+xml;base64,PHN2Zz4=" })).rejects.toThrow("can't be read");
    expect((await close(first, [{ lineNo: 1, quantity: 5 }], { outcomeNote: "One crate broken", signature: PNG })).status).toBe("differences");
    // The failed attempts left nothing behind, and the refused crate counts as still to send.
    const d = await tx((t) => getDelivery(t, first, [branch]));
    expect(d!.lines[0]!.accepted).toBe("5.000");
    expect(d!.proofs).toHaveLength(1);
    expect((await tx((t) => saleToDeliver(t, SALE, [branch])))!.lines.map((l) => l.left)).toEqual([5, 4]);
  });

  it("can't be changed once closed, apart from adding a missing photo once", async () => {
    await expect(close(first, [{ lineNo: 1, quantity: 6 }])).rejects.toThrow("already closed");
    await expect(tx((t) => failDelivery(t, first, "Changed my mind", by()))).rejects.toThrow("already closed");
    await tx((t) => addDeliveryPhoto(t, ORG, first, PNG, by()));
    await expect(tx((t) => addDeliveryPhoto(t, ORG, first, PNG, by()))).rejects.toThrow("already has a photo");
  });

  it("frees the goods when nobody was there, and refunding takes them off what is left", async () => {
    const b = await make([{ lineNo: 1, quantity: 5 }]);
    await tx((t) => createRefund(t, ORG, { saleId: SALE, lines: [{ lineNo: 1, quantity: 1 }], method: "cash", reason: "Broken crate" }, { userId: "u", refundMax: 1e9 }));
    await expect(tx((t) => sendDelivery(t, b.id, { driver: "Kamau" }, by()))).rejects.toThrow("was refunded after");
    await tx((t) => failDelivery(t, b.id, "Refunded one", by()));
    expect((await tx((t) => saleToDeliver(t, SALE, [branch])))!.lines.map((l) => l.left)).toEqual([4, 4]);
    expect((await tx((t) => listDeliveries(t, { branchIds: [branch], open: true })))).toHaveLength(0);
    expect((await tx((t) => listDeliveries(t, { branchIds: [branch], open: false }))).map((d) => [d.number, d.hasProof])).toEqual([["DN-00002", false], ["DN-00001", true]]);
  });

  it("stops listing a sale when everything went or someone says so", async () => {
    await tx((t) => closeRest(t, SALE, by()));
    expect(await tx((t) => stillToSend(t, [branch]))).toEqual([]);
  });

  it("is invisible to other shops", async () => {
    expect(await withTenant(db, "org_other", (t) => getDelivery(t, first))).toBeNull();
  });
});
