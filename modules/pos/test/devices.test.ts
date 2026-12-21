import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { branches, schema, sql, withTenant } from "@tecler/db";
import { DeviceError, checkDevice, deviceHealth, listDevices, registerDevice, renameDevice, setDeviceRevoked, touchDevice } from "../src/devices";

const migrationsFolder = fileURLToPath(new URL("../../../packages/db/migrations", import.meta.url));

let db: ReturnType<typeof drizzle<typeof schema>>;
let client: PGlite;
let main = "";
let westlands = "";
let otherBranch = "";
const ORG = "org_dev";
const OTHER = "org_other";
const TILL = "6f1c2a52-8c1e-4a43-9b6e-0d6f3c1f9a01";
const PHONE = "7a2d3b63-9d2f-4b54-8c7f-1e7a4d2a0b12";

beforeAll(async () => {
  client = new PGlite();
  db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder });
  await db.execute(sql`insert into "organization"(id, name, slug) values (${ORG}, 'Kilimani Mini-mart', 'kilimani'), (${OTHER}, 'Other shop', 'other')`);
  await db.execute(sql`insert into "user"(id, name, email, email_verified, created_at, updated_at) values
    ('u_owner', 'Achieng', 'achieng@example.com', true, now(), now()),
    ('u_cashier', 'Kamau', 'kamau@example.com', true, now(), now())`);
  await client.exec(`
    create role tecler_app;
    grant usage on schema core, inventory, pos to tecler_app;
    grant select, insert, update, delete on all tables in schema public, core, inventory, pos to tecler_app;
    grant usage on all sequences in schema core, inventory, pos to tecler_app;
    set role tecler_app;
  `);
  await withTenant(db, ORG, async (tx) => {
    main = (await tx.insert(branches).values({ orgId: ORG, name: "Main" }).returning())[0]!.id;
    westlands = (await tx.insert(branches).values({ orgId: ORG, name: "Westlands" }).returning())[0]!.id;
  });
  await withTenant(db, OTHER, async (tx) => {
    otherBranch = (await tx.insert(branches).values({ orgId: OTHER, name: "Elsewhere" }).returning())[0]!.id;
  });
});

const tx = <T>(work: Parameters<typeof withTenant<T>>[2]) => withTenant(db, ORG, work);

describe("devices", () => {
  it("registers a till to a branch, and re-registering renames or moves it", async () => {
    const first = await tx((t) => registerDevice(t, ORG, "u_owner", { deviceId: TILL, name: "Front counter", branchId: main, platform: "android", installed: true }));
    expect(first.created).toBe(true);
    expect(await tx((t) => checkDevice(t, TILL))).toEqual({ status: "ok", name: "Front counter", branchId: main });

    const again = await tx((t) => registerDevice(t, ORG, "u_owner", { deviceId: TILL, name: "Counter 1", branchId: westlands }));
    expect(again.created).toBe(false);
    expect(again.device).toMatchObject({ name: "Counter 1", branchId: westlands, platform: "android", installed: true, registeredBy: "u_owner" });
  });

  it("won't register a device to another shop's branch", async () => {
    await expect(tx((t) => registerDevice(t, ORG, "u_owner", { deviceId: PHONE, name: "Phone", branchId: otherBranch }))).rejects.toThrow(DeviceError);
  });

  it("checks in with pending and failed counts, and lists devices with names", async () => {
    await tx((t) => registerDevice(t, ORG, "u_cashier", { deviceId: PHONE, name: "Kamau's phone", branchId: main, platform: "ios" }));
    const oldest = new Date(Date.now() - 2 * 3600_000).toISOString();
    await tx((t) => touchDevice(t, PHONE, "u_cashier", { synced: false, status: { pending: 4, failed: 1, oldestPendingAt: oldest, installed: true } }));

    const list = await tx((t) => listDevices(t));
    const phone = list.find((d) => d.id === PHONE)!;
    expect(phone).toMatchObject({ name: "Kamau's phone", branchName: "Main", pendingSales: 4, failedSales: 1, installed: true, lastSeenByName: "Kamau", registeredByName: "Kamau", lastSyncAt: null });
    expect(phone.oldestPendingAt?.toISOString()).toBe(oldest);
    expect(deviceHealth(phone)).toBe("failing");

    await tx((t) => touchDevice(t, PHONE, "u_cashier", { synced: true, status: { pending: 0, failed: 0, oldestPendingAt: oldest } }));
    const after = (await tx((t) => listDevices(t))).find((d) => d.id === PHONE)!;
    expect(after).toMatchObject({ pendingSales: 0, failedSales: 0, oldestPendingAt: null });
    expect(after.lastSyncAt).not.toBeNull();
    expect(deviceHealth(after)).toBe("ok");
  });

  it("revokes a lost device so it can't sync or re-register, and allows it again", async () => {
    await tx((t) => setDeviceRevoked(t, PHONE, true, "u_owner"));
    expect(await tx((t) => checkDevice(t, PHONE))).toEqual({ status: "revoked" });
    await expect(tx((t) => registerDevice(t, ORG, "u_cashier", { deviceId: PHONE, name: "Sneaky", branchId: main }))).rejects.toThrow(/removed/);

    // A check-in from a revoked device changes nothing.
    await tx((t) => touchDevice(t, PHONE, "u_cashier", { synced: true, status: { pending: 9, failed: 0 } }));
    const revoked = (await tx((t) => listDevices(t))).find((d) => d.id === PHONE)!;
    expect(revoked.pendingSales).toBe(0);
    expect(deviceHealth(revoked)).toBe("revoked");
    // Removed devices sort last.
    expect((await tx((t) => listDevices(t))).at(-1)!.id).toBe(PHONE);

    await tx((t) => setDeviceRevoked(t, PHONE, false, "u_owner"));
    expect((await tx((t) => checkDevice(t, PHONE))).status).toBe("ok");
  });

  it("renames, and rejects empty names", async () => {
    await tx((t) => renameDevice(t, TILL, "Butchery till"));
    expect(await tx((t) => checkDevice(t, TILL))).toMatchObject({ name: "Butchery till" });
    await expect(tx((t) => renameDevice(t, TILL, "  "))).rejects.toThrow(DeviceError);
  });

  it("keeps each shop's devices apart", async () => {
    expect(await withTenant(db, OTHER, (t) => checkDevice(t, TILL))).toEqual({ status: "unregistered" });
    expect(await withTenant(db, OTHER, (t) => listDevices(t))).toEqual([]);
    // The same device id can be registered in another shop without touching this one.
    await withTenant(db, OTHER, (t) => registerDevice(t, OTHER, "u_owner", { deviceId: TILL, name: "Other till", branchId: otherBranch }));
    expect(await tx((t) => checkDevice(t, TILL))).toMatchObject({ name: "Butchery till" });
  });
});

describe("deviceHealth", () => {
  const now = new Date("2026-12-21T12:00:00Z");
  const base = { revokedAt: null, lastSeenAt: new Date("2026-12-21T11:59:00Z"), failedSales: 0, pendingSales: 0, oldestPendingAt: null };
  it("flags never-synced, stale and behind tills", () => {
    expect(deviceHealth({ ...base, lastSeenAt: null }, now)).toBe("never");
    expect(deviceHealth({ ...base, lastSeenAt: new Date("2026-12-20T10:00:00Z") }, now)).toBe("stale");
    expect(deviceHealth({ ...base, pendingSales: 3, oldestPendingAt: new Date("2026-12-21T11:50:00Z") }, now)).toBe("ok");
    expect(deviceHealth({ ...base, pendingSales: 3, oldestPendingAt: new Date("2026-12-21T11:00:00Z") }, now)).toBe("behind");
  });
});
