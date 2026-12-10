import { Card } from "@/components/ui/card";
import { kes } from "@/lib/utils";
import { requireShop } from "@/lib/session";
import { getDb, sales, sql, withTenant } from "@tecler/db";

export const dynamic = "force-dynamic";

export default async function Dashboard() {
  const shop = await requireShop();
  const today = await withTenant(getDb(), shop.orgId, async (tx) => {
    const [row] = await tx
      .select({
        count: sql<number>`count(*)::int`,
        total: sql<string>`coalesce(sum(${sales.total}), 0)`,
        tax: sql<string>`coalesce(sum(${sales.totalTax}), 0)`,
        pendingEtims: sql<number>`count(*) filter (where ${sales.etimsStatus} = 'pending')::int`,
      })
      .from(sales)
      .where(sql`${sales.soldAt} >= date_trunc('day', now() at time zone 'Africa/Nairobi') at time zone 'Africa/Nairobi'`);
    return row!;
  });

  const tiles = [
    ["Sales today", kes(Number(today.total))],
    ["Receipts", String(today.count)],
    ["VAT collected", kes(Number(today.tax))],
    ["Awaiting KRA signing", String(today.pendingEtims)],
  ];

  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-display text-3xl font-bold">Today</h1>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {tiles.map(([label, value]) => (
          <Card key={label}>
            <p className="text-sm text-muted">{label}</p>
            <p className="mt-2 font-display text-3xl font-bold">{value}</p>
          </Card>
        ))}
      </div>
    </div>
  );
}
