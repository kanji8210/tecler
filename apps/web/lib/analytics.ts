import "server-only";
import { getDb, withTenant } from "@tecler/db";
import { hasFeature } from "@tecler/module-analytics";
import { performanceWithFreshForecasts } from "@tecler/module-analytics/server";
import { can, type ShopContext } from "./session";

export const PERIODS = [30, 90] as const;

/** Read branch and period from the URL, limited to the user's branches. */
export function scope(shop: ShopContext, params: { branch?: string; period?: string }) {
  const branch = shop.branches.find((b) => b.id === params.branch) ?? shop.branches[0];
  const period = PERIODS.find((p) => String(p) === params.period) ?? 30;
  return { branch, period };
}

/** What this user may see on the analytics screens. */
export function analyticsAccess(shop: ShopContext) {
  return {
    costs: can(shop, "analytics.view_cost") || can(shop, "inventory.view_cost"),
    refresh: can(shop, "analytics.refresh"),
    rules: can(shop, "analytics.rules"),
    exportCsv: can(shop, "analytics.export"),
    forecasts: hasFeature(shop.plan, "forecasts"),
    reorder: hasFeature(shop.plan, "reorder"),
  };
}

export async function loadPerformance(shop: ShopContext, branchId: string, period: number) {
  const refresh = hasFeature(shop.plan, "forecasts");
  return withTenant(getDb(), shop.orgId, (tx) => performanceWithFreshForecasts(tx, shop.orgId, branchId, period, { refresh }));
}

export const qty = (n: number, digits = 1) =>
  new Intl.NumberFormat("en-KE", { maximumFractionDigits: digits }).format(n);
export const pct = (n: number | null) => (n == null ? "—" : `${Math.round(n * 100)}%`);
export const shortKes = (n: number) =>
  new Intl.NumberFormat("en-KE", { style: "currency", currency: "KES", notation: Math.abs(n) >= 100_000 ? "compact" : "standard", maximumFractionDigits: Math.abs(n) >= 100_000 ? 1 : 0 }).format(n);

export const MODEL_LABEL: Record<string, string> = {
  SeasonalNaive: "Same day last week",
  WindowAverage: "28-day average",
  SES: "Exponential smoothing",
  HoltWinters: "Holt-Winters (weekly pattern)",
  CrostonSBA: "Croston (slow seller)",
  TSB: "TSB (slow seller, fading)",
  ADIDA: "ADIDA (slow seller)",
};

export const CLASS_LABEL: Record<string, string> = {
  smooth: "Sells every day, steady amounts",
  erratic: "Sells every day, amounts jump around",
  intermittent: "Sells on some days only",
  lumpy: "Sells rarely, in varying amounts",
};
