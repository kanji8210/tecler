import { Card } from "@/components/ui/card";
import { kes } from "@/lib/utils";
import { requireShop } from "@/lib/session";
import { getDb, withTenant } from "@tecler/db";
import { listProducts, stockLevels } from "@tecler/module-inventory/server";
import { ProductForm } from "./product-form";

export const dynamic = "force-dynamic";

export default async function Products() {
  const shop = await requireShop();
  const { rows, levels } = await withTenant(getDb(), shop.orgId, async (tx) => ({
    rows: await listProducts(tx),
    levels: await stockLevels(tx, shop.branchId),
  }));

  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-display text-3xl font-bold">Products</h1>
      <Card><ProductForm /></Card>
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b border-line text-muted">
            <tr><th className="p-3">Name</th><th className="p-3">Barcode</th><th className="p-3">Tax</th><th className="p-3 text-right">Price</th><th className="p-3 text-right">In stock</th></tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={5} className="p-6 text-center text-muted">No products yet. Add your first one above.</td></tr>}
            {rows.map((p) => (
              <tr key={p.id} className="border-b border-line last:border-0">
                <td className="p-3 font-medium">{p.name}</td>
                <td className="p-3 text-muted">{p.barcode ?? "—"}</td>
                <td className="p-3">{p.taxType}</td>
                <td className="p-3 text-right">{kes(Number(p.unitPrice))}</td>
                <td className="p-3 text-right">{levels.get(p.id) ?? 0} {p.unit}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
