import { ModuleRegistry, defineModule } from "@tecler/platform";
import { posModule } from "@tecler/module-pos";
import { inventoryModule } from "@tecler/module-inventory";
import { settingsModule } from "@tecler/module-settings";

const soon = (id: string, name: string, description: string, minPlan: "duka" | "biashara" | "supermarket") =>
  defineModule({ id, name, description, minPlan, defaults: {}, permissions: {}, nav: [], status: "coming_soon" });

/** Every module the platform knows about. New modules register here. */
export const registry = new ModuleRegistry([
  defineModule({
    id: "dashboard",
    name: "Dashboard",
    description: "Today's sales, payments, stock alerts and setup steps.",
    minPlan: "duka",
    core: true,
    defaults: { manager: "user", supervisor: "user", accountant: "read", cashier: "read", stock_clerk: "read" },
    permissions: { "dashboard.view": "read", "dashboard.money": "user" },
    nav: [{ label: "Dashboard", href: "/app", icon: "LayoutDashboard", minLevel: "read" }],
  }),
  posModule,
  inventoryModule,
  settingsModule,
  soon("procurement", "TECLER Procurement", "Suppliers and purchase orders.", "biashara"),
  soon("crm", "TECLER CRM", "Customers, credit book and loyalty.", "duka"),
  soon("analytics", "TECLER Analytics", "Trends, forecasts and reorder suggestions.", "duka"),
  soon("accounting", "TECLER Accounting", "Ledger and financial statements.", "supermarket"),
]);
