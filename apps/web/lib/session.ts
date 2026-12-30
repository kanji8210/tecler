import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { ROLE_PRESETS, effectivePlan, type AccessContext, type AccessLevel, type Plan, type Role } from "@tecler/platform";
import { asc, branches, eq, getDb, hasDatabase, member, orgSettings, organization, session, withTenant } from "@tecler/db";
import { loadAccess } from "@tecler/module-settings/server";
import { getAuth } from "./auth";
import { billingState, type BillingState } from "./billing";
import { ACT_AS_COOKIE, actingRole } from "./act-as";
import { registry } from "./modules";

export interface ShopContext {
  userId: string;
  userName: string;
  userEmail: string;
  /** Whether the person has confirmed their email (owners get a reminder until they do). */
  emailVerified: boolean;
  orgId: string;
  shopName: string;
  /** The role this person works as right now (their own, or a lower one they switched to). */
  role: Role;
  /** Their own role in the shop. */
  realRole: Role;
  /** Set while they work as a lower role. */
  actingAs: Role | null;
  access: AccessContext;
  /** The user's level in each active module. */
  levels: Record<string, AccessLevel>;
  plan: Plan;
  enabledModules: string[];
  /** Branches this user may work in. */
  branches: { id: string; name: string }[];
  allBranches: boolean;
  /** The branch the back office and till use by default (first allowed). */
  branchId: string;
  limits: { discountMaxPct: number; refundMax: number };
  /** Where the shop is in its free trial or paid time. */
  billing: BillingState;
  /** On the plan with backup. */
  backupPlan: boolean;
}

/** TECLER_PLAN_OVERRIDE=biashara (or supermarket) unlocks plan features for local testing. */
function planOverride(): Plan | null {
  const v = process.env.TECLER_PLAN_OVERRIDE;
  return v === "duka" || v === "biashara" || v === "supermarket" ? v : null;
}

/** "suspended": a TECLER platform admin paused the whole shop. */
export type ShopProblem = "no_database" | "signed_out" | "no_shop" | "disabled" | "suspended";

/** Whether this browser is signed in. If that can't be checked, say no: the website must open even when the database is down. */
export async function isSignedIn(): Promise<boolean> {
  if (!hasDatabase()) return false;
  const h = await headers();
  return getAuth().api.getSession({ headers: h }).then(Boolean, () => false);
}

/** The signed-in user and their active shop, or why there isn't one. */
export async function loadShop(): Promise<ShopContext | ShopProblem> {
  if (!hasDatabase()) return "no_database";
  const s = await getAuth().api.getSession({ headers: await headers() });
  if (!s) return "signed_out";

  const db = getDb();
  let orgId = s.session.activeOrganizationId;
  if (!orgId) {
    // Staff added by an owner have a shop but no active one yet: use their first shop.
    const [first] = await db.select({ orgId: member.organizationId }).from(member).where(eq(member.userId, s.user.id)).orderBy(asc(member.createdAt)).limit(1);
    if (!first) return "no_shop";
    orgId = first.orgId;
    await db.update(session).set({ activeOrganizationId: orgId }).where(eq(session.id, s.session.id));
  }
  const shopId = orgId;
  const [org] = await db.select({ name: organization.name, suspendedAt: organization.suspendedAt, trialEndsAt: organization.trialEndsAt, paidUntil: organization.paidUntil, backupPlan: organization.backupPlan }).from(organization).where(eq(organization.id, shopId)).limit(1);
  if (!org) return "no_shop";
  if (org.suspendedAt) return "suspended";

  return withTenant(db, shopId, async (tx): Promise<ShopContext | ShopProblem> => {
    const a = await loadAccess(tx, shopId, s.user.id);
    if (!a) return "no_shop";
    if (!a.active) return "disabled";
    const [settings] = await tx.select().from(orgSettings).limit(1);
    const all = await tx.select({ id: branches.id, name: branches.name }).from(branches).orderBy(branches.createdAt);
    const allowed = a.allBranches ? all : all.filter((b) => a.branchIds.includes(b.id));
    const plan = planOverride() ?? effectivePlan(settings?.plan);
    const enabledModules = settings?.enabledModules ?? ["pos", "inventory"];
    // Working as a lower role: that role's default access and limits, never more than their own.
    const acting = actingRole(a.role, (await cookies()).get(ACT_AS_COOKIE)?.value);
    const role = acting ?? a.role;
    const access: AccessContext = acting ? { role: acting } : { role: a.role, overrides: a.overrides };
    const preset = ROLE_PRESETS[role];
    const limits = acting
      ? { discountMaxPct: Math.min(a.discountMaxPct, preset.limits.discountMaxPct), refundMax: Math.min(a.refundMax, preset.limits.refundMax) }
      : { discountMaxPct: a.discountMaxPct, refundMax: a.refundMax };
    return {
      userId: s.user.id,
      userName: s.user.name,
      userEmail: s.user.email,
      emailVerified: Boolean(s.user.emailVerified),
      orgId: shopId,
      shopName: org.name,
      role,
      realRole: a.role,
      actingAs: acting,
      access,
      levels: registry.levels(access, plan, enabledModules),
      plan,
      enabledModules,
      branches: allowed,
      allBranches: a.allBranches,
      branchId: allowed[0]?.id ?? "",
      limits,
      billing: billingState(org),
      backupPlan: org.backupPlan,
    };
  });
}

/** For pages: the shop, or a redirect to setup, sign in, onboarding or the disabled page. */
export async function requireShop(): Promise<ShopContext> {
  const shop = await loadShop();
  if (shop === "no_database") redirect("/setup");
  if (shop === "signed_out") redirect("/sign-in");
  if (shop === "no_shop") {
    // A platform admin without a shop of their own lands on the admin dashboard.
    const { currentUser, isSuperAdmin } = await import("./admin");
    redirect(isSuperAdmin(await currentUser()) ? "/admin" : "/onboarding");
  }
  if (shop === "disabled") redirect("/disabled");
  if (shop === "suspended") {
    // A platform admin can still reach the admin pages from their own paused test shop.
    const { currentUser, isSuperAdmin } = await import("./admin");
    redirect(isSuperAdmin(await currentUser()) ? "/admin?paused=1" : "/suspended");
  }
  return shop;
}

export function can(shop: ShopContext, permission: string): boolean {
  return registry.can(shop.plan, shop.enabledModules, shop.access, permission);
}

/** For pages: send people without the right to the dashboard. */
export async function requirePermission(permission: string): Promise<ShopContext> {
  const shop = await requireShop();
  if (!can(shop, permission)) redirect("/app?denied=1");
  return shop;
}
