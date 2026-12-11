import { describe, expect, it } from "vitest";
import { atLeast, defineModule, ModuleRegistry } from "./index";

const pos = defineModule({
  id: "pos", name: "POS", description: "", minPlan: "duka", requires: ["inventory"],
  defaults: { manager: "manager", supervisor: "manager", cashier: "user", accountant: "read" },
  permissions: { "pos.sell": "user", "pos.refund": "manager", "pos.reports": "read" },
  nav: [
    { label: "Till", href: "/till", icon: "ShoppingCart", minLevel: "user" },
    { label: "Sales", href: "/app/sales", icon: "Receipt", minLevel: "read" },
  ],
});
const inventory = defineModule({
  id: "inventory", name: "Inventory", description: "", minPlan: "duka",
  defaults: { manager: "manager", stock_clerk: "user", cashier: "read" },
  permissions: { "inventory.receive": "user", "inventory.adjust": "manager" },
  nav: [{ label: "Products", href: "/app/products", icon: "Package", minLevel: "user" }],
});
const settings = defineModule({
  id: "settings", name: "Settings", description: "", minPlan: "duka", core: true,
  defaults: { manager: "manager" },
  permissions: { "settings.users": "manager", "settings.company": "admin" },
  nav: [{ label: "Users", href: "/app/settings/users", icon: "Users", minLevel: "manager" }],
});
const procurement = defineModule({
  id: "procurement", name: "Procurement", description: "", minPlan: "biashara", defaults: {}, permissions: {}, nav: [],
});

describe("ModuleRegistry", () => {
  const reg = new ModuleRegistry([pos, inventory, settings, procurement]);
  const on = ["pos", "inventory"];

  it("gates modules by plan and keeps core modules on", () => {
    expect(reg.active("duka", ["pos", "inventory", "procurement"]).map((m) => m.id)).toEqual(["pos", "inventory", "settings"]);
    expect(reg.active("biashara", ["procurement"]).map((m) => m.id)).toEqual(["settings", "procurement"]);
  });

  it("drops modules whose dependencies are off", () => {
    expect(reg.active("duka", ["pos"]).map((m) => m.id)).toEqual(["settings"]);
  });

  it("gives owners admin everywhere", () => {
    expect(reg.can("duka", on, { role: "owner" }, "settings.company")).toBe(true);
    expect(reg.can("duka", on, { role: "manager" }, "settings.company")).toBe(false);
  });

  it("filters menus and permissions by role defaults", () => {
    expect(reg.nav("duka", on, { role: "cashier" }).map((n) => n.label)).toEqual(["Till", "Sales"]);
    expect(reg.nav("duka", on, { role: "accountant" }).map((n) => n.label)).toEqual(["Sales"]);
    expect(reg.can("duka", on, { role: "cashier" }, "pos.sell")).toBe(true);
    expect(reg.can("duka", on, { role: "cashier" }, "pos.refund")).toBe(false);
    expect(reg.can("duka", on, { role: "stock_clerk" }, "pos.sell")).toBe(false);
  });

  it("lets per-user overrides raise or lower a module's level", () => {
    const cashierWithStock = { role: "cashier" as const, overrides: { inventory: "user" as const } };
    expect(reg.can("duka", on, cashierWithStock, "inventory.receive")).toBe(true);
    const managerNoPos = { role: "manager" as const, overrides: { pos: "none" as const } };
    expect(reg.can("duka", on, managerNoPos, "pos.reports")).toBe(false);
  });

  it("orders access levels", () => {
    expect(atLeast("manager", "user")).toBe(true);
    expect(atLeast("read", "user")).toBe(false);
    expect(atLeast(undefined, "read")).toBe(false);
  });
});

import { effectivePlan, PLAN_TIERS_ENABLED } from "./index";
describe("plan tiers", () => {
  it("gives every shop the top tier while tiers are off", () => {
    expect(PLAN_TIERS_ENABLED).toBe(false);
    expect(effectivePlan("duka")).toBe("supermarket");
    expect(effectivePlan(null)).toBe("supermarket");
  });
});
