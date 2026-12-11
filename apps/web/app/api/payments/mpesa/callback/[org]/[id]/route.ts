import { NextResponse } from "next/server";
import { getDb, withTenant } from "@tecler/db";
import { applyMpesaCallback, checkToken } from "@tecler/module-pos/payments";

export const dynamic = "force-dynamic";

/** Safaricom posts the STK result here. The URL carries a signature only TECLER can make. */
export async function POST(req: Request, { params }: { params: Promise<{ org: string; id: string }> }) {
  const { org, id } = await params;
  if (!checkToken(new URL(req.url).searchParams.get("t"), org, id)) return NextResponse.json({ ResultCode: 1, ResultDesc: "Rejected" }, { status: 401 });
  const body = await req.json().catch(() => null);
  await withTenant(getDb(), org, (tx) => applyMpesaCallback(tx, id, body)).catch(() => false);
  return NextResponse.json({ ResultCode: 0, ResultDesc: "Accepted" });
}
