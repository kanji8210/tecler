import { NextResponse } from "next/server";
import { getDb, withTenant } from "@tecler/db";
import { syncPushBody } from "@tecler/module-pos";
import { recordSale } from "@tecler/module-pos/server";
import { can, loadShop } from "@/lib/session";

export const dynamic = "force-dynamic";

const STATUS = { no_database: 503, signed_out: 401, no_shop: 403, disabled: 403 } as const;

/**
 * Tills push sales queued while offline. Each sale is recorded in its own
 * transaction and is idempotent by id, so retries are always safe.
 */
export async function POST(req: Request) {
  const shop = await loadShop();
  if (typeof shop === "string") return NextResponse.json({ error: shop }, { status: STATUS[shop] });
  if (!can(shop, "pos.sell")) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const parsed = syncPushBody.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: "invalid", issues: parsed.error.issues }, { status: 400 });

  const allowed = new Set(shop.branches.map((b) => b.id));
  const db = getDb();
  const results = [];
  for (const sale of parsed.data.sales) {
    if (!allowed.has(sale.branchId)) {
      results.push({ id: sale.id, status: "error" as const, error: "You don't work in this branch." });
      continue;
    }
    if (sale.originalSaleId && !can(shop, "pos.refund")) {
      results.push({ id: sale.id, status: "error" as const, error: "You don't have permission to refund." });
      continue;
    }
    try {
      results.push(await withTenant(db, shop.orgId, (tx) => recordSale(tx, shop.orgId, parsed.data.deviceId, sale, shop.userId)));
    } catch (e) {
      results.push({ id: sale.id, status: "error" as const, error: e instanceof Error ? e.message : "failed" });
    }
  }
  return NextResponse.json({ results });
}
