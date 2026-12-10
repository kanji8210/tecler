import "server-only";
import { PLAN_ORDER } from "@tecler/platform";
import { getDb, withTenant } from "@tecler/db";
import { shopGmroi, type ProductPerformance } from "@tecler/module-analytics";
import { loadPerformance, refreshProductDays } from "@tecler/module-analytics/server";
import { can, type ShopContext } from "./session";

export interface AnalyticsView {
  branchId: string;
  branchName: string;
  /** Forecasts, XYZ grades and reorder suggestions: Biashara plan and up. */
  advanced: boolean;
  /** May see costs, margins and GMROI. */
  showCost: boolean;
  canEditRules: boolean;
  rows: ProductPerformance[];
  shopGmroi: number | null;
}

/** Pick the branch from ?branch= if the user works there, else their first branch. */
export function pickBranch(shop: ShopContext, wanted?: string) {
  return shop.branches.find((b) => b.id === wanted) ?? shop.branches[0] ?? null;
}

export async function loadAnalytics(shop: ShopContext, branchParam?: string): Promise<AnalyticsView | null> {
  const branch = pickBranch(shop, branchParam);
  if (!branch) return null;
  const advanced = PLAN_ORDER.indexOf(shop.plan) >= PLAN_ORDER.indexOf("biashara");
  const rows = await withTenant(getDb(), shop.orgId, async (tx) => {
    await refreshProductDays(tx, shop.orgId);
    return loadPerformance(tx, { branchId: branch.id, advanced });
  });
  const showCost = can(shop, "analytics.view_cost");
  return {
    branchId: branch.id,
    branchName: branch.name,
    advanced,
    showCost,
    canEditRules: advanced && can(shop, "analytics.reorder"),
    rows,
    shopGmroi: showCost ? shopGmroi(rows) : null,
  };
}

// ---- formatting --------------------------------------------------------

export const fmt = (n: number, digits = 0) => n.toLocaleString("en-KE", { maximumFractionDigits: digits, minimumFractionDigits: digits });
export const pct = (n: number | null) => (n == null ? "—" : `${Math.round(n * 100)}%`);
/** How long stock lasts; zero or negative stock (sales not yet received in) reads as out of stock. */
export const lasts = (onHand: number, d: number | null) => (onHand <= 0 ? "Out of stock" : cover(d));
export const cover = (d: number | null) => (d == null ? "Not selling" : d >= 365 ? "1 year +" : d < 1 ? "Under a day" : `${fmt(d)} day${Math.round(d) === 1 ? "" : "s"}`);
export const shortDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-KE", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
