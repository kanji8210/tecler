import { NextResponse } from "next/server";
import { getDb, withTenant } from "@tecler/db";
import { audit } from "@tecler/module-settings/server";
import { TillError, closeShift, closeShiftInput, currentShift, openShift, openShiftInput, type ShiftView } from "@tecler/module-pos/till";
import { can, loadShop } from "@/lib/session";

export const dynamic = "force-dynamic";

const STATUS = { no_database: 503, signed_out: 401, no_shop: 403, disabled: 403, suspended: 403 } as const;

const json = (s: ShiftView | null) => NextResponse.json({ shift: s });

/** The cashier's open shift in their branch, with takings so far. */
export async function GET() {
  const shop = await loadShop();
  if (typeof shop === "string") return NextResponse.json({ error: shop }, { status: STATUS[shop] });
  if (!can(shop, "pos.sell")) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!shop.branchId) return json(null);
  return json(await withTenant(getDb(), shop.orgId, (tx) => currentShift(tx, shop.userId, shop.branchId)));
}

/** { action: "open", openingFloat } or { action: "close", shiftId, countedCash, note }. */
export async function POST(req: Request) {
  const shop = await loadShop();
  if (typeof shop === "string") return NextResponse.json({ error: shop }, { status: STATUS[shop] });
  if (!can(shop, "pos.sell")) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;

  try {
    if (body.action === "open") {
      const parsed = openShiftInput.safeParse({ branchId: shop.branchId, openingFloat: body.openingFloat, deviceId: body.deviceId });
      if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Check the float" }, { status: 400 });
      const s = await withTenant(getDb(), shop.orgId, async (tx) => {
        const s = await openShift(tx, shop.orgId, shop.userId, parsed.data);
        await audit(tx, { orgId: shop.orgId, userId: shop.userId, action: "shift.opened", entity: "shift", entityId: s.id, data: { number: s.number, openingFloat: s.openingFloat } });
        return s;
      });
      return json(s);
    }
    if (body.action === "close") {
      const parsed = closeShiftInput.safeParse(body);
      if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Check the cash counted" }, { status: 400 });
      const s = await withTenant(getDb(), shop.orgId, async (tx) => {
        const s = await closeShift(tx, shop.userId, parsed.data, { anyCashier: can(shop, "pos.shift_close") });
        await audit(tx, { orgId: shop.orgId, userId: shop.userId, action: "shift.closed", entity: "shift", entityId: s.id, data: { number: s.number, expectedCash: s.expectedCash, countedCash: s.countedCash, cashVariance: s.cashVariance } });
        return s;
      });
      return json(s);
    }
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (e) {
    if (e instanceof TillError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
}
