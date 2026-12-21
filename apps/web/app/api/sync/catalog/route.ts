import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { getDb, withTenant } from "@tecler/db";
import { listProducts, stockLevels } from "@tecler/module-inventory/server";
import { paymentOptions } from "@tecler/module-pos/payments";
import { checkDevice, touchDevice } from "@tecler/module-pos/devices";
import { letterhead } from "@/lib/documents";
import { can, loadShop } from "@/lib/session";

export const dynamic = "force-dynamic";

const STATUS = { no_database: 503, signed_out: 401, no_shop: 403, disabled: 403, suspended: 403 } as const;

/**
 * Everything a till needs to sell offline: branch, products, prices, stock and
 * receipt details.
 *
 * `?device=<id>` sells from the branch that device is registered to (when the
 * person works there) and reports whether the device is registered.
 * `?version=<v>` is the catalogue version the till already holds: when nothing
 * changed, `products` is left out and only stock and settings are sent, which
 * keeps frequent syncs small on mobile data.
 */
export async function GET(req: Request) {
  const shop = await loadShop();
  if (typeof shop === "string") return NextResponse.json({ error: shop }, { status: STATUS[shop] });
  if (!can(shop, "pos.sell")) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const url = new URL(req.url);
  const deviceId = url.searchParams.get("device")?.slice(0, 80) ?? "";
  const haveVersion = url.searchParams.get("version") ?? "";
  const allowed = new Set(shop.branches.map((b) => b.id));
  const db = getDb();

  const device = deviceId ? await withTenant(db, shop.orgId, (tx) => checkDevice(tx, deviceId)) : ({ status: "unregistered" } as const);
  if (device.status === "revoked") return NextResponse.json({ error: "revoked" }, { status: 403 });
  const branchId = device.status === "ok" && allowed.has(device.branchId) ? device.branchId : shop.branchId;
  if (!branchId) return NextResponse.json({ error: "no_branch" }, { status: 403 });

  const { products, stock, payments, head } = await withTenant(db, shop.orgId, async (tx) => {
    const rows = await listProducts(tx);
    const levels = await stockLevels(tx, branchId);
    const products = rows.map((p) => ({
      id: p.id,
      name: p.name,
      barcode: p.barcode,
      itemCode: p.itemCode ?? "",
      classCode: p.classCode ?? "",
      taxType: p.taxType,
      unit: p.unit,
      unitPrice: Number(p.unitPrice),
    }));
    const stock: Record<string, number> = {};
    for (const p of rows) stock[p.id] = levels.get(p.id) ?? 0;
    if (device.status === "ok") await touchDevice(tx, deviceId, shop.userId, { synced: true });
    return { products, stock, payments: await paymentOptions(tx), head: await letterhead(tx, shop.orgId, branchId) };
  });
  const version = createHash("sha1").update(JSON.stringify(products)).digest("base64url").slice(0, 16);

  return NextResponse.json({
    orgId: shop.orgId,
    branchId,
    branches: shop.branches,
    device: device.status === "ok" ? { registered: true, name: device.name, branchId: device.branchId } : { registered: false },
    version,
    /** Left out when the till already has this version. */
    products: version === haveVersion ? undefined : products,
    /** Stock on hand in this branch, by product id. */
    stock,
    cashier: shop.userName,
    role: shop.role,
    realRole: shop.realRole,
    actingAs: shop.actingAs,
    shopName: shop.shopName,
    /** Which prompt-style payments the till can offer. */
    payments,
    limits: shop.limits,
    /** Printed at the top and bottom of till receipts, so they print offline too. */
    receipt: head,
    /** Managers can refund and see every shift. */
    canRefund: can(shop, "pos.refund"),
    syncedAt: new Date().toISOString(),
  });
}
