import "server-only";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import {
  and,
  auditLog,
  branches,
  desc,
  devices,
  eq,
  getDb,
  gte,
  hasDatabase,
  integrations,
  isNull,
  ne,
  member,
  inArray,
  orgSettings,
  organization,
  platformAudit,
  products,
  sales,
  sql,
  user,
  withTenant,
} from "@tecler/db";
import { billingState, type BillingState } from "./billing";
import { getAuth } from "./auth";

/**
 * Super admins run TECLER itself, not a shop. They are listed by email in
 * SUPER_ADMIN_EMAILS (comma separated) and must have confirmed that email, so
 * someone who signs up with an admin's address before them gets nothing.
 * The admin pages read shops' data. The only changes they make are pausing a shop and sending
 * an owner's confirm link again, and each one is written to the platform log.
 */
export function superAdminEmails(): string[] {
  return (process.env.SUPER_ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isSuperAdmin(u: { email: string; emailVerified?: boolean | null } | null | undefined): boolean {
  return Boolean(u && u.emailVerified && superAdminEmails().includes(u.email.toLowerCase()));
}

export async function currentUser() {
  if (!hasDatabase()) return null;
  const s = await getAuth().api.getSession({ headers: await headers() });
  return s?.user ?? null;
}

/** For admin pages. Anyone else gets a plain "not found", so the pages don't advertise themselves. */
export async function requireSuperAdmin() {
  const u = await currentUser();
  if (!u) redirect("/sign-in?next=/admin");
  if (!isSuperAdmin(u)) notFound();
  return u;
}

const DAY = 24 * 3600 * 1000;
const num = (v: unknown) => Number(v ?? 0);
const date = (v: unknown) => (v ? new Date(v as string) : null);

/** Start of today in Nairobi, as a UTC instant. */
export function startOfTodayNairobi(now = new Date()) {
  const eat = new Date(now.getTime() + 3 * 3600 * 1000);
  return new Date(Date.UTC(eat.getUTCFullYear(), eat.getUTCMonth(), eat.getUTCDate()) - 3 * 3600 * 1000);
}

export interface ShopSummary {
  id: string;
  name: string;
  createdAt: Date;
  /** When a platform admin paused the shop, if they did. */
  suspendedAt: Date | null;
  suspendedReason: string | null;
  billing: BillingState;
  backupPlan: boolean;
  owner: { id: string; name: string; email: string; verified: boolean } | null;
  staff: number;
  branches: number;
  products: number;
  tills: number;
  tillsSeenToday: number;
  tillsWithWaitingSales: number;
  salesToday: number;
  salesTodayCount: number;
  sales30d: number;
  sales30dCount: number;
  lastSaleAt: Date | null;
  kraPin: boolean;
  paymentsConnected: string[];
}

/** What each shop has set up and sold. One small transaction per shop, as that shop (row-level security). */
async function shopStats(orgId: string, now: Date) {
  const db = getDb();
  const today = startOfTodayNairobi(now);
  const since30 = new Date(now.getTime() - 30 * DAY);
  return withTenant(db, orgId, async (tx) => {
    const [b] = await tx.select({ n: sql<number>`count(*)` }).from(branches);
    const [p] = await tx.select({ n: sql<number>`count(*)` }).from(products).where(eq(products.active, true));
    const [d] = await tx
      .select({
        n: sql<number>`count(*)`,
        seenToday: sql<number>`count(*) filter (where ${devices.lastSeenAt} >= ${today.toISOString()})`,
        waiting: sql<number>`count(*) filter (where ${devices.pendingSales} > 0 or ${devices.failedSales} > 0)`,
      })
      .from(devices)
      .where(isNull(devices.revokedAt));
    const [s] = await tx
      .select({
        today: sql<string>`coalesce(sum(${sales.total}) filter (where ${sales.soldAt} >= ${today.toISOString()}), 0)`,
        todayCount: sql<number>`count(*) filter (where ${sales.soldAt} >= ${today.toISOString()})`,
        total: sql<string>`coalesce(sum(${sales.total}), 0)`,
        count: sql<number>`count(*)`,
      })
      .from(sales)
      .where(and(eq(sales.status, "completed"), gte(sales.soldAt, since30)));
    const [last] = await tx.select({ at: sql<string>`max(${sales.soldAt})` }).from(sales).where(eq(sales.status, "completed"));
    const [settings] = await tx.select({ kraPin: orgSettings.kraPin }).from(orgSettings).limit(1);
    const pays = await tx.select({ provider: integrations.provider }).from(integrations).where(eq(integrations.enabled, true));
    return {
      branches: num(b?.n),
      products: num(p?.n),
      tills: num(d?.n),
      tillsSeenToday: num(d?.seenToday),
      tillsWithWaitingSales: num(d?.waiting),
      salesToday: num(s?.today),
      salesTodayCount: num(s?.todayCount),
      sales30d: num(s?.total),
      sales30dCount: num(s?.count),
      lastSaleAt: date(last?.at),
      kraPin: Boolean(settings?.kraPin),
      paymentsConnected: pays.map((x) => x.provider),
    };
  });
}

/** Runs `work` over `items`, at most `limit` at a time. */
async function mapLimit<T, R>(items: T[], limit: number, work: (t: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await work(items[i]!);
      }
    }),
  );
  return out;
}

export async function loadShops(now = new Date()): Promise<ShopSummary[]> {
  const db = getDb();
  const orgs = await db.select().from(organization).orderBy(desc(organization.createdAt));
  const members = await db
    .select({ orgId: member.organizationId, role: member.role, userId: user.id, name: user.name, email: user.email, verified: user.emailVerified, joined: member.createdAt })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId));
  const stats = await mapLimit(orgs, 5, (o) => shopStats(o.id, now));
  return orgs.map((o, i) => {
    const people = members.filter((m) => m.orgId === o.id);
    const owner = people.filter((m) => m.role === "owner").sort((a, b) => a.joined.getTime() - b.joined.getTime())[0];
    return {
      id: o.id,
      name: o.name,
      createdAt: o.createdAt,
      suspendedAt: o.suspendedAt ?? null,
      suspendedReason: o.suspendedReason ?? null,
      billing: billingState(o, now),
      backupPlan: o.backupPlan,
      owner: owner ? { id: owner.userId, name: owner.name, email: owner.email, verified: owner.verified } : null,
      staff: people.length,
      ...stats[i]!,
    };
  });
}

export interface SignUp {
  id: string;
  name: string;
  email: string;
  verified: boolean;
  createdAt: Date;
  shops: string[];
}

/** Accounts made in the last 30 days, with the shops they belong to (none = stuck before naming a shop). */
export async function loadRecentSignUps(now = new Date()): Promise<SignUp[]> {
  const db = getDb();
  const rows = await db
    .select({ id: user.id, name: user.name, email: user.email, verified: user.emailVerified, createdAt: user.createdAt, shop: organization.name })
    .from(user)
    .leftJoin(member, eq(member.userId, user.id))
    .leftJoin(organization, eq(organization.id, member.organizationId))
    .where(gte(user.createdAt, new Date(now.getTime() - 30 * DAY)))
    .orderBy(desc(user.createdAt))
    .limit(200);
  const byUser = new Map<string, SignUp>();
  for (const r of rows) {
    const u = byUser.get(r.id) ?? { id: r.id, name: r.name, email: r.email, verified: r.verified, createdAt: r.createdAt, shops: [] };
    if (r.shop) u.shops.push(r.shop);
    byUser.set(r.id, u);
  }
  return [...byUser.values()];
}

export async function loadUserTotals(now = new Date()) {
  const db = getDb();
  const [t] = await db
    .select({
      total: sql<number>`count(*)`,
      verified: sql<number>`count(*) filter (where ${user.emailVerified})`,
      week: sql<number>`count(*) filter (where ${user.createdAt} >= ${new Date(now.getTime() - 7 * DAY).toISOString()})`,
    })
    .from(user);
  return { total: num(t?.total), verified: num(t?.verified), week: num(t?.week) };
}

export interface ShopDetail {
  shop: ShopSummary;
  settings: { kraPin: string | null; legalName: string | null; phone: string | null; email: string | null; address: string | null } | null;
  people: { id: string; name: string; email: string; role: string; verified: boolean; joined: Date }[];
  branches: { name: string; etimsBranchId: string }[];
  tills: { name: string; platform: string | null; installed: boolean; lastSyncAt: Date | null; pendingSales: number; failedSales: number; revoked: boolean }[];
  days: { day: string; total: number; count: number }[];
}

export async function loadShopDetail(orgId: string, now = new Date()): Promise<ShopDetail | null> {
  const shop = (await loadShops(now)).find((s) => s.id === orgId);
  if (!shop) return null;
  const db = getDb();
  const people = await db
    .select({ id: user.id, name: user.name, email: user.email, role: member.role, verified: user.emailVerified, joined: member.createdAt })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(eq(member.organizationId, orgId))
    .orderBy(member.createdAt);
  const rest = await withTenant(db, orgId, async (tx) => {
    const [settings] = await tx
      .select({ kraPin: orgSettings.kraPin, legalName: orgSettings.legalName, phone: orgSettings.phone, email: orgSettings.email, address: orgSettings.address })
      .from(orgSettings)
      .limit(1);
    const br = await tx.select({ name: branches.name, etimsBranchId: branches.etimsBranchId }).from(branches).orderBy(branches.createdAt);
    const tl = await tx.select().from(devices).orderBy(desc(devices.lastSeenAt));
    const days = await tx
      .select({
        day: sql<string>`to_char(${sales.soldAt} at time zone 'Africa/Nairobi', 'YYYY-MM-DD')`,
        total: sql<string>`sum(${sales.total})`,
        count: sql<number>`count(*)`,
      })
      .from(sales)
      .where(and(eq(sales.status, "completed"), gte(sales.soldAt, new Date(now.getTime() - 14 * DAY))))
      .groupBy(sql`1`)
      .orderBy(sql`1`);
    return { settings: settings ?? null, br, tl, days };
  });
  return {
    shop,
    settings: rest.settings,
    people,
    branches: rest.br,
    tills: rest.tl.map((t) => ({
      name: t.name,
      platform: t.platform,
      installed: t.installed,
      lastSyncAt: t.lastSyncAt,
      pendingSales: t.pendingSales,
      failedSales: t.failedSales,
      revoked: Boolean(t.revokedAt),
    })),
    days: rest.days.map((d) => ({ day: d.day, total: num(d.total), count: num(d.count) })),
  };
}

/** Where a shop is in getting started, for the onboarding column. */
export function setupStage(s: ShopSummary): { label: string; tone: "ok" | "warn" | "muted" | "bad" } {
  if (s.suspendedAt) return { label: "Paused", tone: "bad" };
  if (s.salesTodayCount > 0 || (s.lastSaleAt && Date.now() - s.lastSaleAt.getTime() < 7 * DAY)) return { label: "Selling", tone: "ok" };
  if (s.lastSaleAt) return { label: "Gone quiet", tone: "warn" };
  if (s.tills > 0) return { label: "Till set up, no sales", tone: "warn" };
  if (s.products > 0) return { label: "Products added", tone: "muted" };
  return { label: "Just signed up", tone: "muted" };
}

/** Trial and payment, for the shops table. */
export function billingLabel(s: BillingState): { label: string; tone: "ok" | "warn" | "muted" | "bad" } {
  if (s.kind === "due") return { label: s.paidBefore ? "Payment due" : "Trial ended", tone: "warn" };
  const days = `${s.daysLeft} ${s.daysLeft === 1 ? "day" : "days"} left`;
  return s.kind === "trial" ? { label: `Trial, ${days}`, tone: "muted" } : { label: `Paid, ${days}`, tone: "ok" };
}

/** Filters for the shops table. */
export const SHOP_FILTERS = {
  all: "All shops",
  selling: "Selling this week",
  quiet: "Not selling",
  unconfirmed: "Owner email not confirmed",
  stuck: "Tills with stuck sales",
  due: "Payment due",
  paused: "Paused",
} as const;
export type ShopFilter = keyof typeof SHOP_FILTERS;

export function filterShops(shops: ShopSummary[], q: string, filter: ShopFilter, now = new Date()): ShopSummary[] {
  const term = q.trim().toLowerCase();
  return shops.filter((s) => {
    if (term && ![s.name, s.owner?.name, s.owner?.email].some((v) => v?.toLowerCase().includes(term))) return false;
    const selling = Boolean(s.lastSaleAt && now.getTime() - s.lastSaleAt.getTime() < 7 * DAY);
    switch (filter) {
      case "selling": return selling;
      case "quiet": return !selling && !s.suspendedAt;
      case "unconfirmed": return Boolean(s.owner && !s.owner.verified);
      case "stuck": return s.tillsWithWaitingSales > 0;
      case "due": return s.billing.kind === "due" && !s.suspendedAt;
      case "paused": return Boolean(s.suspendedAt);
      default: return true;
    }
  });
}

export type AdminAction = "shop.suspend" | "shop.reactivate" | "shop.paid" | "shop.backup_on" | "shop.backup_off" | "coupon.create" | "coupon.on" | "coupon.off" | "user.resend_verification";

/** Writes what a platform admin did to the platform log. Outside any shop transaction on purpose. */
export async function logAdmin(
  admin: { id: string; email: string },
  action: AdminAction,
  target: { orgId?: string | null; userId?: string | null; data?: Record<string, unknown> },
) {
  await getDb().insert(platformAudit).values({
    adminUserId: admin.id,
    adminEmail: admin.email,
    action,
    orgId: target.orgId ?? null,
    targetUserId: target.userId ?? null,
    data: target.data ?? null,
  });
}

export interface ActivityItem {
  at: Date;
  kind: "admin" | "signup" | "shop" | "shop_event";
  /** One line, in plain words. */
  text: string;
  who: string | null;
  shop: { id: string; name: string } | null;
}

const ADMIN_TEXT: Record<string, string> = {
  "shop.suspend": "Paused the shop",
  "shop.reactivate": "Switched the shop back on",
  "shop.paid": "Recorded a payment",
  "shop.backup_on": "Moved the shop to the plan with backup",
  "shop.backup_off": "Moved the shop to the plan without backup",
  "coupon.create": "Made a coupon",
  "coupon.on": "Switched a coupon on",
  "coupon.off": "Switched a coupon off",
  "user.resend_verification": "Sent the confirm-email link again",
};

/** "sale.refunded" becomes "Sale refunded". */
export function describeAction(action: string): string {
  const words = action.replace(/[._]/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Platform admins' actions, newest first; for one shop when orgId is given. */
export async function loadAdminLog(orgId?: string, limit = 100) {
  const db = getDb();
  const rows = await db
    .select()
    .from(platformAudit)
    .where(orgId ? eq(platformAudit.orgId, orgId) : undefined)
    .orderBy(desc(platformAudit.at))
    .limit(limit);
  return rows.map((r) => ({ ...r, text: ADMIN_TEXT[r.action] ?? describeAction(r.action) }));
}

/**
 * Everything that happened on TECLER in the last `days` days: admins' actions, sign-ups,
 * new shops, and what people did inside each shop (its own audit log, read as that shop).
 */
export async function loadPlatformActivity(days = 7, now = new Date()): Promise<ActivityItem[]> {
  const db = getDb();
  const since = new Date(now.getTime() - days * DAY);
  const orgs = await db.select({ id: organization.id, name: organization.name, createdAt: organization.createdAt }).from(organization);
  const shopOf = new Map(orgs.map((o) => [o.id, { id: o.id, name: o.name }]));

  const adminRows = await db.select().from(platformAudit).where(gte(platformAudit.at, since)).orderBy(desc(platformAudit.at)).limit(200);
  const signUps = await db
    .select({ id: user.id, name: user.name, email: user.email, createdAt: user.createdAt })
    .from(user)
    .where(gte(user.createdAt, since))
    .orderBy(desc(user.createdAt))
    .limit(200);
  const shopEvents = (
    await mapLimit(orgs, 5, (o) =>
      withTenant(db, o.id, (tx) =>
        tx
          .select({ at: auditLog.at, action: auditLog.action, userId: auditLog.userId, orgId: auditLog.orgId })
          .from(auditLog)
          // "Shop created" already comes from the shop list, with shops made before the audit log.
          .where(and(gte(auditLog.at, since), ne(auditLog.action, "shop.created")))
          .orderBy(desc(auditLog.at))
          .limit(50),
      ),
    )
  ).flat();

  const ids = [...new Set([...shopEvents.map((e) => e.userId), ...adminRows.map((r) => r.targetUserId)].filter((x): x is string => Boolean(x)))];
  const people = ids.length ? await db.select({ id: user.id, name: user.name, email: user.email }).from(user).where(inArray(user.id, ids)) : [];
  const personOf = new Map(people.map((p) => [p.id, p]));

  const items: ActivityItem[] = [
    ...adminRows.map((r) => {
      const target = r.targetUserId ? personOf.get(r.targetUserId) : null;
      const reason = r.data && typeof r.data === "object" && "reason" in r.data ? String((r.data as { reason?: unknown }).reason ?? "") : "";
      return {
        at: r.at,
        kind: "admin" as const,
        text: `${ADMIN_TEXT[r.action] ?? describeAction(r.action)}${target ? ` (${target.email})` : ""}${reason ? `: ${reason}` : ""}`,
        who: r.adminEmail,
        shop: r.orgId ? shopOf.get(r.orgId) ?? null : null,
      };
    }),
    ...signUps.map((u) => ({ at: u.createdAt, kind: "signup" as const, text: `Signed up (${u.email})`, who: u.name, shop: null })),
    ...orgs.filter((o) => o.createdAt >= since).map((o) => ({ at: o.createdAt, kind: "shop" as const, text: "Shop created", who: null, shop: { id: o.id, name: o.name } })),
    ...shopEvents.map((e) => ({
      at: e.at,
      kind: "shop_event" as const,
      text: describeAction(e.action),
      who: e.userId ? personOf.get(e.userId)?.name ?? null : null,
      shop: shopOf.get(e.orgId) ?? null,
    })),
  ];
  return items.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 300);
}
