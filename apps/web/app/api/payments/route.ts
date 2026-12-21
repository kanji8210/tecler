import { NextResponse } from "next/server";
import { getDb, withTenant } from "@tecler/db";
import { startPayment, startPaymentInput } from "@tecler/module-pos/payments";
import { publicBaseUrl } from "@/lib/payments";
import { can, loadShop } from "@/lib/session";

export const dynamic = "force-dynamic";
const STATUS = { no_database: 503, signed_out: 401, no_shop: 403, disabled: 403, suspended: 403 } as const;

/** The till starts an M-Pesa prompt or a Pesapal payment page. */
export async function POST(req: Request) {
  const shop = await loadShop();
  if (typeof shop === "string") return NextResponse.json({ error: shop }, { status: STATUS[shop] });
  if (!can(shop, "pos.sell")) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const parsed = startPaymentInput.safeParse({ ...(await req.json()), reference: shop.shopName.slice(0, 40) });
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "invalid" }, { status: 400 });
  if (!shop.branches.some((b) => b.id === parsed.data.branchId)) return NextResponse.json({ error: "You don't work in this branch." }, { status: 403 });
  const payment = await withTenant(getDb(), shop.orgId, (tx) => startPayment(tx, shop.orgId, shop.userId, parsed.data, publicBaseUrl(req)));
  return NextResponse.json(payment);
}
