import { describe, expect, it } from "vitest";
import { defineModule, ModuleRegistry } from "./index";

const pos = defineModule({
  id: "pos", name: "POS", description: "", minPlan: "duka", requires: ["inventory"],
  permissions: { "pos.sell": ["owner", "cashier"], "pos.refund": ["owner", "manager"] },
  nav: [{ label: "Till", href: "/till", icon: "ShoppingCart" }],
});
const inventory = defineModule({
  id: "inventory", name: "Inventory", description: "", minPlan: "duka",
  permissions: { "inventory.adjust": ["owner", "manager"] },
  nav: [{ label: "Products", href: "/app/products", icon: "Package", roles: ["owner", "manager"] }],
});
const procurement = defineModule({
  id: "procurement", name: "Procurement", description: "", minPlan: "biashara", permissions: {}, nav: [],
});

describe("ModuleRegistry", () => {
  const reg = new ModuleRegistry([pos, inventory, procurement]);

  it("gates modules by plan", () => {
    expect(reg.active("duka", ["pos", "inventory", "procurement"]).map((m) => m.id)).toEqual(["pos", "inventory"]);
    expect(reg.active("biashara", ["procurement"]).map((m) => m.id)).toEqual(["procurement"]);
  });

  it("drops modules whose dependencies are off", () => {
    expect(reg.active("duka", ["pos"]).map((m) => m.id)).toEqual([]);
  });

  it("filters menus and permissions by role", () => {
    expect(reg.nav("duka", ["pos", "inventory"], "cashier").map((n) => n.label)).toEqual(["Till"]);
    expect(reg.can("duka", ["pos", "inventory"], "cashier", "pos.sell")).toBe(true);
    expect(reg.can("duka", ["pos", "inventory"], "cashier", "pos.refund")).toBe(false);
  });
});
