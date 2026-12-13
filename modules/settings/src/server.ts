import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import {
  and, asc, auditLog, branches, departments, desc, eq, member, orgSettings, staff, staffAccess, staffBranches, user,
  type TenantTx,
} from "@tecler/db";
import { ROLE_PRESETS, type AccessLevel, type Role } from "@tecler/platform";
import { DEFAULT_DEPARTMENTS, branchInput, departmentInput, shopProfileInput, staffInput, type ShopProfileInput, type StaffInput } from "./index";

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export async function hashPin(pin: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(pin, salt, 32);
  return `${salt.toString("hex")}:${key.toString("hex")}`;
}

export async function verifyPin(pin: string, stored: string): Promise<boolean> {
  const [saltHex, keyHex] = stored.split(":");
  if (!saltHex || !keyHex) return false;
  const key = await scrypt(pin, Buffer.from(saltHex, "hex"), 32);
  return timingSafeEqual(key, Buffer.from(keyHex, "hex"));
}

export interface AuditEntry {
  orgId: string;
  userId: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  data?: unknown;
}

/** Append to the audit log. The database refuses updates and deletes on it. */
export async function audit(tx: TenantTx, e: AuditEntry) {
  await tx.insert(auditLog).values({ orgId: e.orgId, userId: e.userId, action: e.action, entity: e.entity, entityId: e.entityId ?? null, data: e.data ?? null });
}

export async function listAudit(tx: TenantTx, limit = 200) {
  return tx
    .select({ id: auditLog.id, at: auditLog.at, action: auditLog.action, entity: auditLog.entity, entityId: auditLog.entityId, data: auditLog.data, userName: user.name })
    .from(auditLog)
    .leftJoin(user, eq(user.id, auditLog.userId))
    .orderBy(desc(auditLog.at))
    .limit(limit);
}

/** New shop: default departments and the owner's profile (all branches). */
export async function seedShop(tx: TenantTx, orgId: string, ownerUserId: string) {
  const rows = await tx.insert(departments).values(DEFAULT_DEPARTMENTS.map((name) => ({ orgId, name }))).returning();
  const management = rows.find((d) => d.name === "Management");
  await tx
    .insert(staff)
    .values({ orgId, userId: ownerUserId, departmentId: management?.id ?? null, jobTitle: "Owner", allBranches: true })
    .onConflictDoNothing();
  await audit(tx, { orgId, userId: ownerUserId, action: "shop.created", entity: "organization", entityId: orgId });
}

export interface UserAccess {
  role: Role;
  overrides: Record<string, AccessLevel>;
  allBranches: boolean;
  branchIds: string[];
  active: boolean;
  discountMaxPct: number;
  refundMax: number;
}

/** Everything needed to decide what a signed-in user may do. */
export async function loadAccess(tx: TenantTx, orgId: string, userId: string): Promise<UserAccess | null> {
  const [m] = await tx.select({ role: member.role }).from(member).where(and(eq(member.organizationId, orgId), eq(member.userId, userId))).limit(1);
  if (!m) return null;
  const role = (m.role in ROLE_PRESETS ? m.role : "cashier") as Role;
  const preset = ROLE_PRESETS[role];
  const [p] = await tx.select().from(staff).where(eq(staff.userId, userId)).limit(1);
  const acc = await tx.select().from(staffAccess).where(eq(staffAccess.userId, userId));
  const br = await tx.select({ id: staffBranches.branchId }).from(staffBranches).where(eq(staffBranches.userId, userId));
  return {
    role,
    overrides: Object.fromEntries(acc.map((a) => [a.moduleId, a.level as AccessLevel])),
    allBranches: role === "owner" || preset.allBranches || Boolean(p?.allBranches),
    branchIds: br.map((b) => b.id),
    active: role === "owner" ? true : (p?.active ?? true),
    discountMaxPct: p?.discountMaxPct != null ? Number(p.discountMaxPct) : preset.limits.discountMaxPct,
    refundMax: p?.refundMax != null ? Number(p.refundMax) : preset.limits.refundMax,
  };
}

/** The user list, like Odoo's Users view. */
export async function listStaff(tx: TenantTx, orgId: string) {
  const rows = await tx
    .select({
      userId: member.userId,
      role: member.role,
      joinedAt: member.createdAt,
      name: user.name,
      email: user.email,
      jobTitle: staff.jobTitle,
      phone: staff.phone,
      active: staff.active,
      allBranches: staff.allBranches,
      department: departments.name,
      hasPin: staff.pinHash,
    })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .leftJoin(staff, and(eq(staff.userId, member.userId), eq(staff.orgId, member.organizationId)))
    .leftJoin(departments, eq(departments.id, staff.departmentId))
    .where(eq(member.organizationId, orgId))
    .orderBy(asc(user.name));
  const br = await tx.select({ userId: staffBranches.userId, name: branches.name }).from(staffBranches).innerJoin(branches, eq(branches.id, staffBranches.branchId));
  return rows.map((r) => ({
    ...r,
    role: r.role as Role,
    active: r.role === "owner" ? true : (r.active ?? true),
    hasPin: Boolean(r.hasPin),
    branches: r.role === "owner" || r.allBranches || ROLE_PRESETS[r.role as Role]?.allBranches ? ["All branches"] : br.filter((b) => b.userId === r.userId).map((b) => b.name),
  }));
}

export async function getStaff(tx: TenantTx, orgId: string, userId: string) {
  const [u] = await tx
    .select({ userId: member.userId, role: member.role, name: user.name, email: user.email })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(and(eq(member.organizationId, orgId), eq(member.userId, userId)))
    .limit(1);
  if (!u) return null;
  const [p] = await tx.select().from(staff).where(eq(staff.userId, userId)).limit(1);
  const access = await loadAccess(tx, orgId, userId);
  return { ...u, role: u.role as Role, profile: p ?? null, access: access! };
}

export async function countActiveOwners(tx: TenantTx, orgId: string) {
  const owners = await tx.select({ userId: member.userId }).from(member).where(and(eq(member.organizationId, orgId), eq(member.role, "owner")));
  return owners.length;
}

export async function countStaff(tx: TenantTx, orgId: string) {
  const rows = await tx.select({ role: member.role }).from(member).where(eq(member.organizationId, orgId));
  return rows.filter((r) => r.role !== "owner").length;
}

/**
 * Save a person's role, department, branches, access rights, limits and PIN.
 * Call checkChange() first; this only writes.
 */
export async function saveStaff(tx: TenantTx, orgId: string, actorId: string, userId: string, raw: StaffInput) {
  const input = staffInput.parse(raw);
  const pinHash = input.pin ? await hashPin(input.pin) : undefined;
  const values = {
    orgId,
    userId,
    departmentId: input.departmentId ?? null,
    jobTitle: input.jobTitle,
    phone: input.phone,
    allBranches: input.allBranches,
    discountMaxPct: input.discountMaxPct == null ? null : input.discountMaxPct.toFixed(2),
    refundMax: input.refundMax == null ? null : input.refundMax.toFixed(2),
    active: input.active,
    updatedAt: new Date(),
    ...(pinHash ? { pinHash } : {}),
  };
  await tx.insert(staff).values(values).onConflictDoUpdate({ target: [staff.orgId, staff.userId], set: values });

  await tx.update(member).set({ role: input.role }).where(and(eq(member.organizationId, orgId), eq(member.userId, userId)));

  await tx.delete(staffBranches).where(eq(staffBranches.userId, userId));
  if (!input.allBranches && input.branchIds.length) {
    await tx.insert(staffBranches).values(input.branchIds.map((branchId) => ({ orgId, userId, branchId })));
  }

  await tx.delete(staffAccess).where(eq(staffAccess.userId, userId));
  const overrides = Object.entries(input.overrides);
  if (overrides.length) {
    await tx.insert(staffAccess).values(overrides.map(([moduleId, level]) => ({ orgId, userId, moduleId, level })));
  }

  const { pin: _pin, ...logged } = input;
  await audit(tx, { orgId, userId: actorId, action: "user.updated", entity: "user", entityId: userId, data: { ...logged, pinChanged: Boolean(pinHash) } });
}

export async function listDepartments(tx: TenantTx) {
  const rows = await tx
    .select({ id: departments.id, name: departments.name, parentId: departments.parentId, active: departments.active, managerName: user.name, managerUserId: departments.managerUserId })
    .from(departments)
    .leftJoin(user, eq(user.id, departments.managerUserId))
    .orderBy(asc(departments.name));
  const people = await tx.select({ departmentId: staff.departmentId }).from(staff);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const fullName = (id: string | null, depth = 0): string => {
    const d = id ? byId.get(id) : undefined;
    if (!d || depth > 5) return "";
    const parent = fullName(d.parentId, depth + 1);
    return parent ? `${parent} / ${d.name}` : d.name;
  };
  return rows
    .map((r) => ({ ...r, fullName: fullName(r.id), people: people.filter((p) => p.departmentId === r.id).length }))
    .sort((a, b) => a.fullName.localeCompare(b.fullName));
}

export async function createDepartment(tx: TenantTx, orgId: string, actorId: string, raw: unknown) {
  const d = departmentInput.parse(raw);
  const [row] = await tx.insert(departments).values({ orgId, name: d.name, parentId: d.parentId ?? null, managerUserId: d.managerUserId ?? null }).returning();
  await audit(tx, { orgId, userId: actorId, action: "department.created", entity: "department", entityId: row!.id, data: d });
  return row!;
}

export async function listBranches(tx: TenantTx) {
  return tx.select({ id: branches.id, name: branches.name }).from(branches).orderBy(asc(branches.createdAt));
}

// ---------------------------------------------------------------------------
// Shop profile and branches (registration)

export async function getShopProfile(tx: TenantTx) {
  const [s] = await tx.select().from(orgSettings).limit(1);
  return s ?? null;
}

/** Save the KRA PIN, legal name and contact details. The shop name itself lives on the organization. */
export async function saveShopProfile(tx: TenantTx, orgId: string, raw: ShopProfileInput) {
  const p = shopProfileInput.parse(raw);
  const values = {
    kraPin: p.kraPin,
    vatRegistered: p.vatRegistered,
    legalName: p.legalName,
    address: p.address,
    phone: p.phone,
    email: p.email,
    receiptFooter: p.receiptFooter,
    updatedAt: new Date(),
  };
  await tx.insert(orgSettings).values({ orgId, ...values }).onConflictDoUpdate({ target: orgSettings.orgId, set: values });
  return p;
}

/** Every branch with its KRA branch id. */
export async function listBranchesFull(tx: TenantTx) {
  return tx.select().from(branches).orderBy(asc(branches.createdAt));
}

export async function addBranch(tx: TenantTx, orgId: string, raw: { name: string; etimsBranchId?: string }) {
  const b = branchInput.parse(raw);
  const [row] = await tx.insert(branches).values({ orgId, name: b.name, etimsBranchId: b.etimsBranchId }).returning();
  return row!;
}
