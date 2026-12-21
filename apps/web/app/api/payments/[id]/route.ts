import { NextResponse } from "next/server";
import { getDb, withTenant } from "@tecler/db";
import { cancelPayment, checkPayment } from "@tecler/module-pos/payments";
import { can, loadShop } from "@/lib/session";

export const dynamic = "force-dynamic";
const STATUS = { no_database: 503, signed_out: 401, no_shop: 403, disabled: 403, suspended: 403 } as const;

async function shopOr401() {
  const shop = await loadShop();
  if (typeof shop === "string") return NextResponse.json({ error: shop }, { status: STATUS[shop] });
  if (!can(shop, "pos.sell")) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  return shop;
}

/** The till polls this until the customer has paid, cancelled or the prompt failed. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const shop = await shopOr401();
  if (shop instanceof NextResponse) return shop;
  const { id } = await params;
  const p = await withTenant(getDb(), shop.orgId, (tx) => checkPayment(tx, id));
  return p ? NextResponse.json(p) : NextResponse.json({ error: "not_found" }, { status: 404 });
}

/** The cashier gave up waiting. */
export async function DELETE(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const shop = await shopOr401();
  if (shop instanceof NextResponse) return shop;
  const { id } = await params;
  const p = await withTenant(getDb(), shop.orgId, (tx) => cancelPayment(tx, id));
  return NextResponse.json(p ?? { error: "not_pending" }, { status: p ? 200 : 409 });
}
