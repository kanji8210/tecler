import { NextResponse } from "next/server";
import { hasFeature } from "@tecler/module-analytics";
import { reorderList } from "@tecler/module-analytics/server";
import { analyticsAccess, loadPerformance, scope } from "@/lib/analytics";
import { can, loadShop } from "@/lib/session";

export const dynamic = "force-dynamic";

const cell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  // Quote everything and defuse spreadsheet formulas.
  return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};

export async function GET(req: Request) {
  const shop = await loadShop();
  if (typeof shop === "string") return NextResponse.json({ error: shop }, { status: 401 });
  if (!can(shop, "analytics.export") || !hasFeature(shop.plan, "reorder")) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { branch } = scope(shop, Object.fromEntries(new URL(req.url).searchParams));
  if (!branch) return NextResponse.json({ error: "no_branch" }, { status: 400 });
  const costs = analyticsAccess(shop).costs;
  const { report } = await loadPerformance(shop, branch.id, 30);
  const head = ["Product", "Unit", "In stock", "Sells a day", "Min", "Max", "Order now", "Order qty", "Order in days", "Supplier", ...(costs ? ["Unit cost", "Est. cost"] : [])];
  const lines = reorderList(report, 7).map((p) => [
    p.name, p.unit, p.onHand, p.dailyRate.toFixed(2), p.reorder.min, p.reorder.max, p.reorder.due ? "yes" : "no",
    p.reorder.quantity, p.reorder.orderInDays ?? "", p.reorder.supplier ?? "",
    ...(costs ? [p.costPrice ?? "", p.reorder.estCost == null ? "" : p.reorder.estCost.toFixed(2)] : []),
  ]);
  const csv = [head, ...lines].map((r) => r.map(cell).join(",")).join("\r\n");
  const date = new Date().toISOString().slice(0, 10);
  return new NextResponse(`﻿${csv}\r\n`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="reorder-${branch.name.replace(/[^\w-]+/g, "-").toLowerCase()}-${date}.csv"`,
    },
  });
}
