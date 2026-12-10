import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { auditLog, branches, departments, schema, sql, staff, withTenant } from "@tecler/db";
import { checkChange, type Actor } from "../src/index";
import { listDepartments, listStaff, loadAccess, saveStaff, seedShop, verifyPin } from "../src/server";

const migrationsFolder = fileURLToPath(new URL("../../../packages/db/migrations", import.meta.url));
let db: ReturnType<typeof drizzle<typeof schema>>;
let client: PGlite;
let branchA = "";

beforeAll(async () => {
  client = new PGlite();
  db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder });
  await client.exec(`
    insert into "organization"(id, name, slug, created_at) values ('org_a','Duka A','a', now()), ('org_b','Duka B','b', now());
    insert into "user"(id, name, email, email_verified, created_at, updated_at) values
      ('u_owner','Wanjiru','w@a.ke',true,now(),now()), ('u_cash','Otieno','o@a.ke',true,now(),now()), ('u_b','Other','x@b.ke',true,now(),now());
    insert into "member"(id, organization_id, user_id, role, created_at) values
      ('m1','org_a','u_owner','owner',now()), ('m2','org_a','u_cash','cashier',now()), ('m3','org_b','u_b','owner',now());
    create role tecler_app;
    grant usage on schema core, inventory, pos to tecler_app;
    grant select, insert, update, delete on all tables in schema core, inventory, pos to tecler_app;
    grant select, update on "user", "member" to tecler_app;
    grant usage on all sequences in schema core, inventory, pos to tecler_app;
    set role tecler_app;
  `);
  await withTenant(db, "org_a", async (tx) => {
    const [b] = await tx.insert(branches).values({ orgId: "org_a", name: "Kawangware" }).returning();
    branchA = b!.id;
    await seedShop(tx, "org_a", "u_owner");
  });
  await withTenant(db, "org_b", (tx) => seedShop(tx, "org_b", "u_b"));
});

describe("staff and departments", () => {
  it("seeds default departments and the owner's profile", async () => {
    const deps = await withTenant(db, "org_a", (tx) => listDepartments(tx));
    expect(deps.map((d) => d.name)).toEqual(["Accounts", "Management", "Sales floor", "Stores"]);
    const owner = await withTenant(db, "org_a", (tx) => loadAccess(tx, "org_a", "u_owner"));
    expect(owner).toMatchObject({ role: "owner", allBranches: true, active: true });
  });

  it("saves role, branches, overrides, limits and a hashed PIN", async () => {
    await withTenant(db, "org_a", (tx) =>
      saveStaff(tx, "org_a", "u_owner", "u_cash", {
        role: "supervisor", departmentId: null, jobTitle: "Floor lead", phone: null, pin: "4821",
        allBranches: false, branchIds: [branchA], overrides: { inventory: "user" }, discountMaxPct: 15, refundMax: null, active: true,
      }),
    );
    const a = await withTenant(db, "org_a", (tx) => loadAccess(tx, "org_a", "u_cash"));
    expect(a).toMatchObject({ role: "supervisor", branchIds: [branchA], overrides: { inventory: "user" }, discountMaxPct: 15, refundMax: 10000 });
    const [p] = await withTenant(db, "org_a", (tx) => tx.select().from(staff).where(sql`user_id = 'u_cash'`));
    expect(p!.pinHash).not.toContain("4821");
    expect(await verifyPin("4821", p!.pinHash!)).toBe(true);
    expect(await verifyPin("0000", p!.pinHash!)).toBe(false);
    const list = await withTenant(db, "org_a", (tx) => listStaff(tx, "org_a"));
    expect(list.find((u) => u.userId === "u_cash")).toMatchObject({ role: "supervisor", branches: ["Kawangware"], hasPin: true });
  });

  it("keeps each shop's staff and departments separate", async () => {
    const deps = await withTenant(db, "org_b", (tx) => tx.select().from(departments));
    expect(deps.every((d) => d.orgId === "org_b")).toBe(true);
    const profiles = await withTenant(db, "org_b", (tx) => tx.select().from(staff));
    expect(profiles.map((p) => p.userId)).toEqual(["u_b"]);
  });

  it("refuses to edit or delete audit entries", async () => {
    const rows = await withTenant(db, "org_a", (tx) => tx.select().from(auditLog));
    expect(rows.map((r) => r.action)).toContain("user.updated");
    await expect(withTenant(db, "org_a", (tx) => tx.delete(auditLog))).rejects.toThrow();
  });
});

describe("who may grant what", () => {
  const owner: Actor = { userId: "o", role: "owner", levels: {}, branchIds: [], allBranches: true };
  const manager: Actor = { userId: "m", role: "manager", levels: { settings: "manager", pos: "manager", inventory: "manager" }, branchIds: ["b1"], allBranches: false };
  const base = { newRole: "cashier" as const, overrides: {}, allBranches: false, branchIds: ["b1"], deactivating: false, activeOwners: 2 };

  it("never leaves a shop without an owner", () => {
    expect(checkChange(owner, { ...base, currentRole: "owner", newRole: "manager", activeOwners: 1 })).toMatch(/at least one active owner/);
    expect(checkChange(owner, { ...base, currentRole: "owner", newRole: "manager", activeOwners: 2 })).toBeNull();
  });

  it("lets managers add staff below them, in their branches only", () => {
    expect(checkChange(manager, base)).toBeNull();
    expect(checkChange(manager, { ...base, newRole: "owner" })).toMatch(/Only an owner/);
    expect(checkChange(manager, { ...base, currentRole: "owner" })).toMatch(/Only an owner/);
    expect(checkChange(manager, { ...base, branchIds: ["b2"] })).toMatch(/branches you work in/);
    expect(checkChange(manager, { ...base, overrides: { settings: "admin" } })).toMatch(/more access/);
  });
});

describe("integrations", () => {
  it("encrypts gateway keys and only shows them masked", async () => {
    process.env.BETTER_AUTH_SECRET = "test-secret-for-encryption";
    const { listIntegrations, saveIntegration, getIntegrationValues } = await import("../src/integrations");
    const { integrations } = await import("@tecler/db");
    await withTenant(db, "org_a", (tx) =>
      saveIntegration(tx, "org_a", "u_owner", "mpesa_daraja", { environment: "sandbox", shortcodeType: "till", shortcode: "174379", consumerKey: "ck_123456", consumerSecret: "cs_abcdef", passkey: "pk_zzzz9999" }, true),
    );
    const [raw] = await withTenant(db, "org_a", (tx) => tx.select().from(integrations));
    expect(raw!.secrets).not.toContain("cs_abcdef");
    const view = await withTenant(db, "org_a", (tx) => listIntegrations(tx));
    expect(view.find((v) => v.provider === "mpesa_daraja")).toMatchObject({ enabled: true, config: { shortcode: "174379" }, secretsSet: { consumerSecret: "••••bcdef".replace("b", "") } });
    // Blank secrets keep the stored value.
    await withTenant(db, "org_a", (tx) => saveIntegration(tx, "org_a", "u_owner", "mpesa_daraja", { environment: "production", shortcodeType: "till", shortcode: "174379" }, true));
    const full = await withTenant(db, "org_a", (tx) => getIntegrationValues(tx, "mpesa_daraja"));
    expect(full).toMatchObject({ values: { environment: "production", consumerSecret: "cs_abcdef" } });
    // Other shops can't see it.
    const other = await withTenant(db, "org_b", (tx) => getIntegrationValues(tx, "mpesa_daraja"));
    expect(other).toBeNull();
  });

  it("refuses to enable an integration with missing keys", async () => {
    const { saveIntegration } = await import("../src/integrations");
    await expect(withTenant(db, "org_a", (tx) => saveIntegration(tx, "org_a", "u_owner", "pesapal", { environment: "sandbox" }, true))).rejects.toThrow(/Fill in/);
  });
});
