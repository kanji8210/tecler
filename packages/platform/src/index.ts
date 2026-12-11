/**
 * TECLER module system. Every business module (POS, Inventory, Procurement, ...)
 * describes itself with a manifest; the apps build menus, access rights and plan
 * gating from the registry instead of hard-coding modules.
 */
import { atLeast, type AccessContext, type AccessLevel, type Role } from "./access";

export * from "./access";

export type Plan = "duka" | "biashara" | "supermarket";

export const PLAN_ORDER: Plan[] = ["duka", "biashara", "supermarket"];

/**
 * Plan tiers are switched off for now: every shop gets every feature with no staff or branch
 * limits. Set this to true to bring back Duka, Biashara and Supermarket limits.
 */
export const PLAN_TIERS_ENABLED = false;

/** The plan a shop is treated as. With tiers off, everyone gets the top tier. */
export function effectivePlan(stored: string | null | undefined): Plan {
  if (!PLAN_TIERS_ENABLED) return "supermarket";
  return PLAN_ORDER.includes(stored as Plan) ? (stored as Plan) : "duka";
}

/** Staff limits per plan (excluding owners). Infinity means no limit. */
export const PLAN_LIMITS: Record<Plan, { staff: number; branches: number; customRoles: boolean }> = {
  duka: { staff: 3, branches: 1, customRoles: false },
  biashara: { staff: 25, branches: 5, customRoles: false },
  supermarket: { staff: Infinity, branches: Infinity, customRoles: true },
};

export interface NavItem {
  label: string;
  href: string;
  /** lucide-react icon name */
  icon: string;
  /** Lowest access level in this module that shows the item. Default "read". */
  minLevel?: AccessLevel;
}

export interface ModuleManifest {
  id: string;
  name: string;
  description: string;
  /** Lowest plan that includes this module. */
  minPlan: Plan;
  /** Modules that must be enabled first. */
  requires?: string[];
  /** Always on, cannot be switched off (dashboard, settings). */
  core?: boolean;
  /** What each access level means in this module, shown on the user screen. */
  levels?: Partial<Record<AccessLevel, string>>;
  /** Default access level per role. Roles not listed get "none"; owners always get "admin". */
  defaults: Partial<Record<Role, AccessLevel>>;
  /** Permissions this module adds and the lowest level that holds them, e.g. "pos.refund": "manager". */
  permissions: Record<string, AccessLevel>;
  nav: NavItem[];
  /** Events this module publishes. */
  publishes?: string[];
  /** Events this module reacts to. */
  subscribes?: string[];
  status?: "available" | "coming_soon";
}

export function defineModule(m: ModuleManifest): ModuleManifest {
  return m;
}

export class ModuleRegistry {
  private modules = new Map<string, ModuleManifest>();

  constructor(manifests: ModuleManifest[] = []) {
    manifests.forEach((m) => this.register(m));
  }

  register(m: ModuleManifest) {
    if (this.modules.has(m.id)) throw new Error(`Module ${m.id} registered twice`);
    this.modules.set(m.id, m);
  }

  all(): ModuleManifest[] {
    return [...this.modules.values()];
  }

  get(id: string) {
    return this.modules.get(id);
  }

  /** Modules a shop can switch on with its plan. */
  availableFor(plan: Plan): ModuleManifest[] {
    const rank = PLAN_ORDER.indexOf(plan);
    return this.all().filter((m) => m.status !== "coming_soon" && PLAN_ORDER.indexOf(m.minPlan) <= rank);
  }

  /** Modules actually active for a shop: core or enabled, allowed by plan, dependencies met. */
  active(plan: Plan, enabled: string[]): ModuleManifest[] {
    const available = this.availableFor(plan);
    const on = new Set(available.filter((m) => m.core || enabled.includes(m.id)).map((m) => m.id));
    return this.all().filter((m) => on.has(m.id) && (m.requires ?? []).every((r) => on.has(r)));
  }

  /** A user's level in one module: owners are admin everywhere, otherwise override or role default. */
  level(ctx: AccessContext, moduleId: string): AccessLevel {
    if (ctx.role === "owner") return "admin";
    const m = this.get(moduleId);
    if (!m) return "none";
    return ctx.overrides?.[moduleId] ?? m.defaults[ctx.role] ?? "none";
  }

  /** Every module's level for a user, for the access-rights screen. */
  levels(ctx: AccessContext, plan: Plan, enabled: string[]): Record<string, AccessLevel> {
    return Object.fromEntries(this.active(plan, enabled).map((m) => [m.id, this.level(ctx, m.id)]));
  }

  /** Menu for a user, filtered by their level in each module. */
  nav(plan: Plan, enabled: string[], ctx: AccessContext): NavItem[] {
    return this.active(plan, enabled).flatMap((m) => {
      const lvl = this.level(ctx, m.id);
      return m.nav.filter((n) => atLeast(lvl, n.minLevel ?? "read"));
    });
  }

  can(plan: Plan, enabled: string[], ctx: AccessContext, permission: string): boolean {
    const moduleId = permission.split(".")[0]!;
    const m = this.active(plan, enabled).find((x) => x.id === moduleId);
    const required = m?.permissions[permission];
    if (!required) return false;
    return atLeast(this.level(ctx, moduleId), required);
  }
}
