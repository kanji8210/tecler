"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, getDb, member, organization, user, withTenant } from "@tecler/db";
import { PLAN_LIMITS, type AccessLevel, type Role } from "@tecler/platform";
import { checkChange, newUserInput, shopProfileInput, staffInput, type Actor } from "@tecler/module-settings";
import { addBranch, audit, countActiveOwners, countStaff, createDepartment, listBranchesFull, saveShopProfile, saveStaff } from "@tecler/module-settings/server";
import { getIntegrationValues, recordTest, saveIntegration } from "@tecler/module-settings/integrations";
import { testConnection } from "@tecler/payments";
import { getAuth } from "@/lib/auth";
import { registry } from "@/lib/modules";
import { requirePermission, type ShopContext } from "@/lib/session";

export interface ActionState { error?: string; ok?: string }

function actorOf(shop: ShopContext): Actor {
  return { userId: shop.userId, role: shop.role, levels: shop.levels, branchIds: shop.branches.map((b) => b.id), allBranches: shop.allBranches };
}

/** Read the role, department, branches, access grid and limits from the user form. */
function readStaffForm(form: FormData, shop: ShopContext) {
  const overrides: Record<string, AccessLevel> = {};
  for (const m of registry.active(shop.plan, shop.enabledModules)) {
    const v = form.get(`access.${m.id}`);
    if (typeof v === "string" && v && v !== "default") overrides[m.id] = v as AccessLevel;
  }
  return staffInput.safeParse({
    role: form.get("role"),
    departmentId: form.get("departmentId") ?? "",
    jobTitle: form.get("jobTitle"),
    phone: form.get("phone"),
    pin: form.get("pin") ?? "",
    allBranches: form.get("allBranches") === "on",
    branchIds: form.getAll("branchIds").map(String),
    overrides,
    discountMaxPct: form.get("discountMaxPct") || null,
    refundMax: form.get("refundMax") || null,
    active: form.get("active") !== "off",
  });
}

export async function createUserAction(_: ActionState, form: FormData): Promise<ActionState> {
  const shop = await requirePermission("settings.users");
  const who = newUserInput.safeParse({ name: form.get("name"), email: form.get("email"), password: form.get("password") });
  if (!who.success) return { error: who.error.issues[0]!.message };
  const input = readStaffForm(form, shop);
  if (!input.success) return { error: input.error.issues[0]!.message };

  const db = getDb();
  const limits = PLAN_LIMITS[shop.plan];
  const [staffCount, owners] = await withTenant(db, shop.orgId, async (tx) => [await countStaff(tx, shop.orgId), await countActiveOwners(tx, shop.orgId)]);
  if (input.data.role !== "owner" && staffCount >= limits.staff) return { error: `Your plan allows ${limits.staff} staff. Upgrade to add more.` };
  const denied = checkChange(actorOf(shop), { newRole: input.data.role, overrides: input.data.overrides, allBranches: input.data.allBranches, branchIds: input.data.branchIds, deactivating: false, activeOwners: owners });
  if (denied) return { error: denied };

  // Reuse the login if this email already has one (e.g. works in another shop).
  let [existing] = await db.select({ id: user.id }).from(user).where(eq(user.email, who.data.email)).limit(1);
  if (existing) {
    const [already] = await db.select({ id: member.id }).from(member).where(and(eq(member.organizationId, shop.orgId), eq(member.userId, existing.id))).limit(1);
    if (already) return { error: "This person is already in your shop." };
  } else {
    const ctx = await getAuth().$context;
    const created = await ctx.internalAdapter.createUser({ name: who.data.name, email: who.data.email, emailVerified: false }, { method: "admin" });
    await ctx.internalAdapter.linkAccount({ userId: created.id, providerId: "credential", accountId: created.id, password: await ctx.password.hash(who.data.password) });
    existing = { id: created.id };
  }
  await db.insert(member).values({ id: randomUUID(), organizationId: shop.orgId, userId: existing.id, role: input.data.role, createdAt: new Date() });
  await withTenant(db, shop.orgId, async (tx) => {
    await saveStaff(tx, shop.orgId, shop.userId, existing!.id, input.data);
    await audit(tx, { orgId: shop.orgId, userId: shop.userId, action: "user.added", entity: "user", entityId: existing!.id, data: { name: who.data.name, email: who.data.email, role: input.data.role } });
  });
  revalidatePath("/app/settings/users");
  redirect(`/app/settings/users/${existing.id}?saved=1`);
}

export async function updateUserAction(userId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const shop = await requirePermission("settings.users");
  const input = readStaffForm(form, shop);
  if (!input.success) return { error: input.error.issues[0]!.message };
  const db = getDb();
  const [target] = await db.select({ role: member.role }).from(member).where(and(eq(member.organizationId, shop.orgId), eq(member.userId, userId))).limit(1);
  if (!target) return { error: "This person is not in your shop." };
  if (userId === shop.userId && input.data.role !== shop.role && shop.role !== "owner") return { error: "You can't change your own role." };
  const owners = await withTenant(db, shop.orgId, (tx) => countActiveOwners(tx, shop.orgId));
  const denied = checkChange(actorOf(shop), {
    currentRole: target.role as Role, newRole: input.data.role, overrides: input.data.overrides,
    allBranches: input.data.allBranches, branchIds: input.data.branchIds, deactivating: !input.data.active, activeOwners: owners,
  });
  if (denied) return { error: denied };
  await withTenant(db, shop.orgId, (tx) => saveStaff(tx, shop.orgId, shop.userId, userId, input.data));
  revalidatePath("/app/settings/users");
  return { ok: "Saved." };
}

export async function createDepartmentAction(_: ActionState, form: FormData): Promise<ActionState> {
  const shop = await requirePermission("settings.departments");
  try {
    await withTenant(getDb(), shop.orgId, (tx) => createDepartment(tx, shop.orgId, shop.userId, {
      name: form.get("name"), parentId: form.get("parentId") ?? "", managerUserId: form.get("managerUserId") ?? "",
    }));
  } catch (e) {
    return { error: e instanceof Error && "issues" in e ? "Enter a department name." : "Could not save the department." };
  }
  revalidatePath("/app/settings/departments");
  return { ok: "Department added." };
}

export async function saveIntegrationAction(provider: string, _: ActionState, form: FormData): Promise<ActionState> {
  const shop = await requirePermission("settings.integrations");
  const values: Record<string, string> = {};
  for (const [k, v] of form.entries()) if (k.startsWith("f.") && typeof v === "string") values[k.slice(2)] = v;
  try {
    await withTenant(getDb(), shop.orgId, (tx) => saveIntegration(tx, shop.orgId, shop.userId, provider, values, form.get("enabled") === "on"));
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not save." };
  }
  revalidatePath("/app/settings/integrations");
  return { ok: "Saved. Keys are stored encrypted." };
}

export async function testIntegrationAction(provider: string): Promise<ActionState> {
  const shop = await requirePermission("settings.integrations");
  const db = getDb();
  const saved = await withTenant(db, shop.orgId, (tx) => getIntegrationValues(tx, provider));
  if (!saved) return { error: "Save the settings first." };
  const r = await testConnection(provider, saved.values);
  await withTenant(db, shop.orgId, (tx) => recordTest(tx, shop.orgId, shop.userId, provider, r.ok, r.message));
  revalidatePath(`/app/settings/integrations/${provider}`);
  return r.ok ? { ok: r.message } : { error: r.message };
}

export async function saveShopProfileAction(_: ActionState, form: FormData): Promise<ActionState> {
  const shop = await requirePermission("settings.company");
  const parsed = shopProfileInput.safeParse({
    name: form.get("name"),
    legalName: form.get("legalName"),
    kraPin: form.get("kraPin"),
    vatRegistered: form.get("vatRegistered") === "on",
    address: form.get("address"),
    phone: form.get("phone"),
    email: form.get("email"),
    receiptFooter: form.get("receiptFooter"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const db = getDb();
  await db.update(organization).set({ name: parsed.data.name }).where(eq(organization.id, shop.orgId));
  await withTenant(db, shop.orgId, async (tx) => {
    await saveShopProfile(tx, shop.orgId, parsed.data);
    await audit(tx, { orgId: shop.orgId, userId: shop.userId, action: "shop.profile_updated", entity: "shop", entityId: shop.orgId, data: { kraPin: parsed.data.kraPin, vatRegistered: parsed.data.vatRegistered } });
  });
  revalidatePath("/app", "layout");
  return { ok: "Shop details saved. They now print on your documents." };
}

export async function addBranchAction(_: ActionState, form: FormData): Promise<ActionState> {
  const shop = await requirePermission("settings.branches");
  const limit = PLAN_LIMITS[shop.plan].branches;
  try {
    const b = await withTenant(getDb(), shop.orgId, async (tx) => {
      const count = (await listBranchesFull(tx)).length;
      if (count >= limit) throw new Error(`LIMIT:${limit}`);
      const row = await addBranch(tx, shop.orgId, { name: String(form.get("name") ?? ""), etimsBranchId: String(form.get("etimsBranchId") || "00") });
      await audit(tx, { orgId: shop.orgId, userId: shop.userId, action: "branch.added", entity: "branch", entityId: row.id, data: { name: row.name } });
      return row;
    });
    revalidatePath("/app/settings/shop");
    return { ok: `${b.name} added. Give staff access to it under Users.` };
  } catch (e) {
    if (e instanceof Error && e.message.startsWith("LIMIT:")) return { error: `Your plan allows ${limit} branch(es).` };
    const issue = (e as { issues?: { message: string }[] }).issues?.[0]?.message;
    return { error: issue ?? "Could not add the branch." };
  }
}
