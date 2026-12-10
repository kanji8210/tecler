/**
 * TECLER module system. Every business module (POS, Inventory, Procurement, ...)
 * describes itself with a manifest; the apps build menus, permissions and plan
 * gating from the registry instead of hard-coding modules.
 */

export type Plan = "duka" | "biashara" | "supermarket";
export type Role = "owner" | "admin" | "manager" | "cashier";

export const PLAN_ORDER: Plan[] = ["duka", "biashara", "supermarket"];

export interface NavItem {
  label: string;
  href: string;
  /** lucide-react icon name */
  icon: string;
  roles?: Role[];
}

export interface ModuleManifest {
  id: string;
  name: string;
  description: string;
  /** Lowest plan that includes this module. */
  minPlan: Plan;
  /** Modules that must be enabled first. */
  requires?: string[];
  /** Permissions this module adds, e.g. "pos.sell", "inventory.adjust". */
  permissions: Record<string, Role[]>;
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

  /** Modules actually active for a shop: enabled, allowed by plan, dependencies met. */
  active(plan: Plan, enabled: string[]): ModuleManifest[] {
    const allowed = new Set(this.availableFor(plan).map((m) => m.id));
    const on = new Set(enabled.filter((id) => allowed.has(id)));
    return this.all().filter((m) => on.has(m.id) && (m.requires ?? []).every((r) => on.has(r)));
  }

  /** Menu for a user, filtered by role. */
  nav(plan: Plan, enabled: string[], role: Role): NavItem[] {
    return this.active(plan, enabled).flatMap((m) => m.nav.filter((n) => !n.roles || n.roles.includes(role)));
  }

  can(plan: Plan, enabled: string[], role: Role, permission: string): boolean {
    const moduleId = permission.split(".")[0]!;
    const m = this.active(plan, enabled).find((x) => x.id === moduleId);
    return Boolean(m?.permissions[permission]?.includes(role));
  }
}
