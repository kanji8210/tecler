import "server-only";
import { ROLE_PRESETS, ROLES, atLeast, type Role } from "@tecler/platform";
import { registry } from "@/lib/modules";
import type { ShopContext } from "@/lib/session";

/** Roles and modules the current user may hand out. */
export function formOptions(shop: ShopContext) {
  const roles = ROLES.filter((r) => shop.role === "owner" || (r !== "owner" && r !== "manager")).map((id: Role) => ({
    id, label: ROLE_PRESETS[id].label, description: ROLE_PRESETS[id].description,
    limits: { discountMaxPct: ROLE_PRESETS[id].limits.discountMaxPct, refundMax: Math.min(ROLE_PRESETS[id].limits.refundMax, 10_000_000) },
  }));
  const modules = registry
    .active(shop.plan, shop.enabledModules)
    .filter((m) => m.levels && (shop.role === "owner" || atLeast(shop.levels[m.id], "read")))
    .map((m) => ({ id: m.id, name: m.name, levels: m.levels ?? {}, defaults: m.defaults }));
  return { roles, modules, canGrantAllBranches: shop.allBranches };
}
