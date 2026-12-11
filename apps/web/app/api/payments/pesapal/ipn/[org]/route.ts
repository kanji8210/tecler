import { NextResponse } from "next/server";
import { getDb, withTenant } from "@tecler/db";
import { applyPesapalIpn, checkToken } from "@tecler/module-pos/payments";

export const dynamic = "force-dynamic";

/** Pesapal calls this when a payment changes. We confirm the status with Pesapal before trusting it. */
export async function GET(req: Request, { params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const q = new URL(req.url).searchParams;
  if (!checkToken(q.get("t"), org, "pesapal-ipn")) return NextResponse.json({ status: 401 }, { status: 401 });
  const orderTrackingId = q.get("OrderTrackingId") ?? "";
  if (orderTrackingId) await withTenant(getDb(), org, (tx) => applyPesapalIpn(tx, orderTrackingId)).catch(() => null);
  return NextResponse.json({
    orderNotificationType: q.get("OrderNotificationType") ?? "IPNCHANGE",
    orderTrackingId,
    orderMerchantReference: q.get("OrderMerchantReference") ?? "",
    status: 200,
  });
}
