import { redirect } from "next/navigation";
import { dashboardFor } from "@/lib/role-dashboards";
import { requireShop } from "@/lib/session";
import { AccountsDashboard } from "./_dashboards/accounts";
import { BusinessDashboard } from "./_dashboards/business";
import { CashierDashboard } from "./_dashboards/cashier";
import { StockDashboard } from "./_dashboards/stock";
import { SupervisorDashboard } from "./_dashboards/supervisor";

export const dynamic = "force-dynamic";

/** Each role lands on the dashboard for its job. `?as=` lets owners preview another role's view. */
export default async function Dashboard({ searchParams }: { searchParams: Promise<{ denied?: string; as?: string }> }) {
  const shop = await requireShop();
  const { denied, as } = await searchParams;
  // Cashiers work at the till. Their day's takings are on the till's shift report.
  if (shop.role === "cashier" && !denied) redirect("/till");
  const kinds = ["business", "supervisor", "cashier", "stock", "accounts"] as const;
  const preview = shop.role === "owner" && kinds.find((k) => k === as);
  const kind = preview || dashboardFor(shop.role);
  const props = { shop, denied: Boolean(denied) };

  const view =
    kind === "cashier" ? <CashierDashboard {...props} /> :
    kind === "supervisor" ? <SupervisorDashboard {...props} /> :
    kind === "stock" ? <StockDashboard {...props} /> :
    kind === "accounts" ? <AccountsDashboard {...props} /> :
    <BusinessDashboard {...props} />;

  if (shop.role !== "owner") return view;
  return (
    <div className="flex flex-col gap-4">
      <nav aria-label="Preview dashboards" className="mx-auto flex w-full max-w-7xl flex-wrap items-center gap-2 text-sm">
        <span className="text-muted">View as:</span>
        {kinds.map((k) => (
          <a key={k} href={k === "business" ? "/app" : `/app?as=${k}`} aria-current={kind === k ? "page" : undefined}
            className={kind === k ? "rounded-full bg-teal px-3 py-1 font-medium text-white" : "rounded-full bg-white px-3 py-1 text-muted ring-1 ring-line hover:text-ink"}>
            {{ business: "Owner", supervisor: "Supervisor", cashier: "Cashier", stock: "Stock clerk", accounts: "Accountant" }[k]}
          </a>
        ))}
      </nav>
      {view}
    </div>
  );
}
