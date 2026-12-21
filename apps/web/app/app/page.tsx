import { redirect } from "next/navigation";
import { dashboardFor } from "@/lib/role-dashboards";
import { requireShop } from "@/lib/session";
import { AccountsDashboard } from "./_dashboards/accounts";
import { BusinessDashboard } from "./_dashboards/business";
import { CashierDashboard } from "./_dashboards/cashier";
import { StockDashboard } from "./_dashboards/stock";
import { SupervisorDashboard } from "./_dashboards/supervisor";

export const dynamic = "force-dynamic";

/** Each role lands on the dashboard for its job. To see another role's, switch role in the sidebar. */
export default async function Dashboard({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const shop = await requireShop();
  const { denied } = await searchParams;
  // Cashiers work at the till. Their day's takings are on the till's shift report.
  if (shop.role === "cashier" && !denied) redirect("/till");
  const kind = dashboardFor(shop.role);
  const props = { shop, denied: Boolean(denied) };

  const view =
    kind === "cashier" ? <CashierDashboard {...props} /> :
    kind === "supervisor" ? <SupervisorDashboard {...props} /> :
    kind === "stock" ? <StockDashboard {...props} /> :
    kind === "accounts" ? <AccountsDashboard {...props} /> :
    <BusinessDashboard {...props} />;

  return view;
}
