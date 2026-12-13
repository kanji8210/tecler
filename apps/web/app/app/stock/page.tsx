import { Card } from "@/components/ui/card";
import { requireShop } from "@/lib/session";
import { getDb, withTenant } from "@tecler/db";
import { listProducts, stockLevels } from "@tecler/module-inventory/server";

export const dynamic = "force-dynamic";

export default async function Stock() {
  const shop = await requireShop();
  const { rows, levels } = await withTenant(getDb(), shop.orgId, async (tx) => ({
    rows: await listProducts(tx),
    levels: await stockLevels(tx, shop.branchId),
  }));
  const low = rows.filter((p) => p.reorderLevel != null && (levels.get(p.id) ?? 0) <= Number(p.reorderLevel));

  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-display text-3xl font-bold">Stock</h1>
      <Card>
        <h2 className="font-display text-lg font-bold">Low stock</h2>
        {low.length === 0 ? (
          <p className="mt-2 text-sm text-muted">Nothing is below its reorder level.</p>
        ) : (
          <ul className="mt-2 list-disc pl-5 text-sm">{low.map((p) => <li key={p.id}>{p.name}: {levels.get(p.id) ?? 0} left</li>)}</ul>
        )}
      </Card>
      <p className="text-sm text-muted">Receive deliveries under Buying, write off spoilage and breakages under Spoilage &amp; adjustments. Transfers between branches and stock takes are next.</p>
    </div>
  );
}
