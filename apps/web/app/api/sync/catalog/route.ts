import { NextResponse } from "next/server";
import { getDb, withTenant } from "@tecler/db";
import { listProducts, stockLevels } from "@tecler/module-inventory/server";
import { paymentOptions } from "@tecler/module-pos/payments";
import { can, loadShop } from "@/lib/session";

export const dynamic = "force-dynamic";

const STATUS = { no_database: 503, signed_out: 401, no_shop: 403, disabled: 403 } as const;

/** Everything a till needs to sell offline: branch, products, prices and stock. */
export async function GET() {
  const shop = await loadShop();
  if (typeof shop === "string") return NextResponse.json({ error: shop }, { status: STATUS[shop] });
  if (!can(shop, "pos.sell")) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!shop.branchId) return NextResponse.json({ error: "no_branch" }, { status: 403 });

  const { products, payments } = await withTenant(getDb(), shop.orgId, async (tx) => {
    const rows = await listProducts(tx);
    const levels = await stockLevels(tx, shop.branchId);
    const products = rows.map((p) => ({
      id: p.id,
      name: p.name,
      barcode: p.barcode,
      itemCode: p.itemCode ?? "",
      classCode: p.classCode ?? "",
      taxType: p.taxType,
      unit: p.unit,
      unitPrice: Number(p.unitPrice),
      onHand: levels.get(p.id) ?? 0,
    }));
    return { products, payments: await paymentOptions(tx) };
  });
  return NextResponse.json({
    branchId: shop.branchId,
    products,
    cashier: shop.userName,
    shopName: shop.shopName,
    /** Which prompt-style payments the till can offer. */
    payments,
    limits: shop.limits,
    syncedAt: new Date().toISOString(),
  });
}
