import "server-only";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import {
  and,
  branches,
  desc,
  devices,
  eq,
  getDb,
  gte,
  hasDatabase,
  integrations,
  isNull,
  member,
  orgSettings,
  organization,
  products,
  sales,
  sql,
  user,
  withTenant,
} from "@tecler/db";
import { getAuth } from "./auth";

/**
 * Super admins run TECLER itself, not a shop. They are listed by email in
 * SUPER_ADMIN_EMAILS (comma separated) and must have confirmed that email, so
 * someone who signs up with an admin's address before them gets nothing.
 * The admin pages only read shops' data; nothing here changes a shop.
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
  owner: { name: string; email: string; verified: boolean } | null;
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
    .select({ orgId: member.organizationId, role: member.role, name: user.name, email: user.email, verified: user.emailVerified, joined: member.createdAt })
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
      owner: owner ? { name: owner.name, email: owner.email, verified: owner.verified } : null,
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
  people: { name: string; email: string; role: string; verified: boolean; joined: Date }[];
  branches: { name: string; etimsBranchId: string }[];
  tills: { name: string; platform: string | null; installed: boolean; lastSyncAt: Date | null; pendingSales: number; failedSales: number; revoked: boolean }[];
  days: { day: string; total: number; count: number }[];
}

export async function loadShopDetail(orgId: string, now = new Date()): Promise<ShopDetail | null> {
  const shop = (await loadShops(now)).find((s) => s.id === orgId);
  if (!shop) return null;
  const db = getDb();
  const people = await db
    .select({ name: user.name, email: user.email, role: member.role, verified: user.emailVerified, joined: member.createdAt })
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
export function setupStage(s: ShopSummary): { label: string; tone: "ok" | "warn" | "muted" } {
  if (s.salesTodayCount > 0 || (s.lastSaleAt && Date.now() - s.lastSaleAt.getTime() < 7 * DAY)) return { label: "Selling", tone: "ok" };
  if (s.lastSaleAt) return { label: "Gone quiet", tone: "warn" };
  if (s.tills > 0) return { label: "Till set up, no sales", tone: "warn" };
  if (s.products > 0) return { label: "Products added", tone: "muted" };
  return { label: "Just signed up", tone: "muted" };
}
