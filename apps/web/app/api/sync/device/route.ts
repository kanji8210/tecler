import { NextResponse } from "next/server";
import { getDb, withTenant } from "@tecler/db";
import { DeviceError, registerDevice, registerDeviceInput } from "@tecler/module-pos/devices";
import { audit } from "@tecler/module-settings/server";
import { can, loadShop } from "@/lib/session";

export const dynamic = "force-dynamic";

const STATUS = { no_database: 503, signed_out: 401, no_shop: 403, disabled: 403, suspended: 403 } as const;

/**
 * Register this device as a till: { deviceId, name, branchId, platform?, installed?, appVersion? }.
 * Calling it again renames the device or moves it to another branch.
 */
export async function POST(req: Request) {
  const shop = await loadShop();
  if (typeof shop === "string") return NextResponse.json({ error: shop }, { status: STATUS[shop] });
  if (!can(shop, "pos.sell")) return NextResponse.json({ error: "You don't have access to the till." }, { status: 403 });

  const parsed = registerDeviceInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Check the details" }, { status: 400 });
  if (!shop.branches.some((b) => b.id === parsed.data.branchId)) return NextResponse.json({ error: "You don't work in that branch." }, { status: 403 });

  try {
    const { device, created } = await withTenant(getDb(), shop.orgId, async (tx) => {
      const r = await registerDevice(tx, shop.orgId, shop.userId, parsed.data);
      await audit(tx, {
        orgId: shop.orgId,
        userId: shop.userId,
        action: r.created ? "device.registered" : "device.updated",
        entity: "device",
        entityId: r.device.id,
        data: { name: r.device.name, branchId: r.device.branchId, platform: r.device.platform },
      });
      return r;
    });
    return NextResponse.json({ device: { id: device.id, name: device.name, branchId: device.branchId }, created });
  } catch (e) {
    if (e instanceof DeviceError) return NextResponse.json({ error: e.message }, { status: 409 });
    throw e;
  }
}
