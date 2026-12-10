import { ModuleRegistry, defineModule } from "@tecler/platform";
import { posModule } from "@tecler/module-pos";
import { inventoryModule } from "@tecler/module-inventory";

/** Every module the platform knows about. New modules register here. */
export const registry = new ModuleRegistry([
  defineModule({
    id: "dashboard",
    name: "Dashboard",
    description: "Today's sales and alerts.",
    minPlan: "duka",
    permissions: {},
    nav: [{ label: "Dashboard", href: "/app", icon: "LayoutDashboard", roles: ["owner", "admin", "manager"] }],
  }),
  posModule,
  inventoryModule,
  defineModule({ id: "procurement", name: "TECLER Procurement", description: "Suppliers and purchase orders.", minPlan: "biashara", permissions: {}, nav: [], status: "coming_soon" }),
  defineModule({ id: "crm", name: "TECLER CRM", description: "Customers, credit book and loyalty.", minPlan: "duka", permissions: {}, nav: [], status: "coming_soon" }),
  defineModule({ id: "analytics", name: "TECLER Analytics", description: "Trends, forecasts and reorder suggestions.", minPlan: "duka", permissions: {}, nav: [], status: "coming_soon" }),
  defineModule({ id: "accounting", name: "TECLER Accounting", description: "Ledger and financial statements.", minPlan: "supermarket", permissions: {}, nav: [], status: "coming_soon" }),
]);
