import "server-only";
import { atLeast } from "@tecler/platform";
import { GROUP_BY, nairobiToday, parseSalesFilter, type GroupBy, type PeriodPreset, type SalesFilter } from "@tecler/module-pos/reports";
import { can, type ShopContext } from "./session";

export type Params = Record<string, string | string[] | undefined>;

export interface SalesAccess {
  /** Sellers (POS level "user") only see their own sales, for today. */
  ownOnly: boolean;
  /** Margin needs cost prices. */
  costs: boolean;
  exportCsv: boolean;
}

export function salesAccess(shop: ShopContext): SalesAccess {
  const level = shop.levels.pos;
  const ownOnly = level === "user";
  return {
    ownOnly,
    costs: !ownOnly && can(shop, "inventory.view_cost"),
    exportCsv: !ownOnly && atLeast(level, "read"),
  };
}

export interface SalesScope {
  filter: SalesFilter;
  period: PeriodPreset | "custom";
  /** The single branch picked, or null for all the user's branches. */
  branchId: string | null;
  groupBy: GroupBy;
  access: SalesAccess;
  today: string;
}

/** Turn URL parameters into a filter the user is allowed to run. */
export function salesScope(shop: ShopContext, params: Params): SalesScope {
  const today = nairobiToday();
  const access = salesAccess(shop);
  const parsed = parseSalesFilter(params, today);
  const one = (k: string) => (Array.isArray(params[k]) ? params[k][0] : params[k]) as string | undefined;
  const picked = shop.branches.find((b) => b.id === one("branch"));
  const filter: SalesFilter = { ...parsed, branchIds: picked ? [picked.id] : shop.branches.map((b) => b.id) };
  let period = parsed.period;
  if (access.ownOnly) {
    filter.cashierId = shop.userId;
    filter.from = today;
    filter.to = today;
    period = "today";
  }
  const by = GROUP_BY.find((g) => g === one("by"));
  const groupBy: GroupBy = by && !(access.ownOnly && (by === "cashier" || by === "day")) ? by : access.ownOnly ? "method" : filter.from === filter.to ? "hour" : "day";
  return { filter, period, branchId: picked?.id ?? null, groupBy, access, today };
}

/** URL parameters for a filter, leaving out defaults. */
export function filterParams(s: SalesScope, extra: Record<string, string | undefined> = {}): URLSearchParams {
  const f = s.filter;
  const q = new URLSearchParams();
  const set = (k: string, v: string | undefined) => { if (v) q.set(k, v); };
  if (s.period !== "custom") set("period", s.period);
  else { set("from", f.from); set("to", f.to); }
  set("branch", s.branchId ?? undefined);
  if (!s.access.ownOnly) set("cashier", f.cashierId);
  set("section", f.sectionId);
  set("product", f.productId);
  set("method", f.method);
  if (f.type && f.type !== "all") set("type", f.type);
  set("etims", f.etims);
  set("q", f.q);
  set("by", s.groupBy);
  for (const [k, v] of Object.entries(extra)) {
    if (v === undefined || v === "") q.delete(k);
    else q.set(k, v);
  }
  return q;
}

export const GROUP_LABEL: Record<GroupBy, string> = {
  day: "Day",
  hour: "Hour",
  cashier: "Cashier",
  section: "Section",
  product: "Product",
  method: "Payment",
  branch: "Branch",
};

export const PERIOD_LABEL: Record<PeriodPreset, string> = {
  today: "Today",
  yesterday: "Yesterday",
  week: "This week",
  month: "This month",
  last_month: "Last month",
};
