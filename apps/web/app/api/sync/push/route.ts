import { NextResponse } from "next/server";
import { getDb, withTenant } from "@tecler/db";
import { syncPushBody } from "@tecler/module-pos";
import { recordSale } from "@tecler/module-pos/server";
import { checkDevice, registerDevice, touchDevice } from "@tecler/module-pos/devices";
import { can, loadShop } from "@/lib/session";

export const dynamic = "force-dynamic";

const STATUS = { no_database: 503, signed_out: 401, no_shop: 403, disabled: 403, suspended: 403 } as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Tills push sales queued while offline. Each sale is recorded in its own
 * transaction and is idempotent by id, so retries are always safe.
 *
 * The body may carry the device's `status` (sales waiting and turned down,
 * counting the ones in this push), which updates the back office device list.
 * A device removed by the owner gets 403 `revoked` and nothing is recorded.
 */
export async function POST(req: Request) {
  const shop = await loadShop();
  if (typeof shop === "string") return NextResponse.json({ error: shop }, { status: STATUS[shop] });
  // Sales already on the device go up even if the person has since switched to a role
  // that doesn't sell (say, an owner now working as stock clerk): they were made with their own rights.
  const seller = shop.actingAs ? { ...shop, access: { role: shop.realRole } } : shop;
  if (!can(seller, "pos.sell")) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const parsed = syncPushBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid", issues: parsed.error.issues }, { status: 400 });
  const { deviceId, sales, status } = parsed.data;

  const db = getDb();
  const allowed = new Set(shop.branches.map((b) => b.id));

  // Tills set up before device registration existed are registered on their first push.
  const device = await withTenant(db, shop.orgId, async (tx) => {
    const d = await checkDevice(tx, deviceId);
    if (d.status !== "unregistered" || !UUID.test(deviceId)) return d;
    const branchId = sales.find((s) => allowed.has(s.branchId))?.branchId ?? shop.branchId;
    if (!branchId) return d;
    await registerDevice(tx, shop.orgId, shop.userId, { deviceId, name: `Till ${deviceId.slice(0, 4).toUpperCase()}`, branchId });
    return checkDevice(tx, deviceId);
  });
  if (device.status === "revoked") return NextResponse.json({ error: "revoked" }, { status: 403 });

  const results = [];
  for (const sale of sales) {
    if (!allowed.has(sale.branchId)) {
      results.push({ id: sale.id, status: "error" as const, error: "You don't work in this branch." });
      continue;
    }
    if (sale.originalSaleId && !can(shop, "pos.refund")) {
      results.push({ id: sale.id, status: "error" as const, error: "You don't have permission to refund." });
      continue;
    }
    try {
      results.push(await withTenant(db, shop.orgId, (tx) => recordSale(tx, shop.orgId, deviceId, sale, shop.userId)));
    } catch (e) {
      results.push({ id: sale.id, status: "error" as const, error: e instanceof Error ? e.message : "failed" });
    }
  }

  if (device.status === "ok") {
    const accepted = results.filter((r) => r.status !== "error").length;
    const rejected = results.length - accepted;
    const after = status ? { ...status, pending: Math.max(0, status.pending - results.length), failed: status.failed + rejected } : null;
    await withTenant(db, shop.orgId, (tx) => touchDevice(tx, deviceId, shop.userId, { synced: true, status: after }));
  }
  return NextResponse.json({ results, serverTime: new Date().toISOString() });
}
