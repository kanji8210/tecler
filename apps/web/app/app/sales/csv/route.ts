import { NextResponse } from "next/server";
import { getDb, withTenant } from "@tecler/db";
import { listSales, methodLabel, salesBreakdown } from "@tecler/module-pos/reports";
import { GROUP_LABEL, salesScope } from "@/lib/sales";
import { can, loadShop } from "@/lib/session";

export const dynamic = "force-dynamic";

/** Most rows one export returns; narrow the dates for more. */
const MAX_ROWS = 5000;

const cell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  // Quote everything and defuse spreadsheet formulas.
  return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};
const money = (v: number) => v.toFixed(2);

export async function GET(req: Request) {
  const shop = await loadShop();
  if (typeof shop === "string") return NextResponse.json({ error: shop }, { status: 401 });
  const params = Object.fromEntries(new URL(req.url).searchParams);
  const scope = salesScope(shop, params);
  if (!can(shop, "pos.reports") || !scope.access.exportCsv) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { filter: f, groupBy, access } = scope;
  const breakdown = params.view === "breakdown";

  const table = await withTenant(getDb(), shop.orgId, async (tx) => {
    if (breakdown) {
      const b = await salesBreakdown(tx, f, groupBy, MAX_ROWS);
      const head = [GROUP_LABEL[groupBy], "Sales", "Refunds", "Items", "Sales total", "Refund total", "Discounts", "Net sales", "Share %", ...(access.costs ? ["Margin (ex VAT)", "Margin %"] : [])];
      return [head, ...b.rows.map((r) => [
        r.label, r.sales, r.refunds, r.items, money(r.salesTotal), money(r.refundTotal), money(r.discounts), money(r.net), (r.share * 100).toFixed(1),
        ...(access.costs ? [r.margin == null ? "" : money(r.margin), r.marginPct == null ? "" : (r.marginPct * 100).toFixed(1)] : []),
      ])];
    }
    const { rows } = await listSales(tx, f, { limit: MAX_ROWS });
    const filtered = Boolean(f.sectionId || f.productId);
    const head = ["Date and time", "Sale no.", "Type", "Branch", "Cashier", "Paid by", "Buyer", "KRA status", "KRA invoice no.", "Items", "Total", ...(filtered ? ["Matching items total"] : [])];
    return [head, ...rows.map((s) => {
      const sign = s.status === "credit_note" ? -1 : 1;
      return [
        s.soldAt.toLocaleString("en-KE", { timeZone: "Africa/Nairobi" }), s.id, sign < 0 ? "Refund" : "Sale", s.branch, s.cashier ?? "", s.methods.map(methodLabel).join(" + "),
        s.buyer ?? "", s.etimsStatus, s.etimsInvoiceNo ?? "", s.items, money(sign * s.total), ...(filtered ? [money(sign * s.matched)] : []),
      ];
    })];
  });

  const csv = table.map((r) => r.map(cell).join(",")).join("\r\n");
  const name = breakdown ? `sales-by-${groupBy}` : "sales";
  return new NextResponse(`﻿${csv}\r\n`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${name}-${f.from}${f.to !== f.from ? `-to-${f.to}` : ""}.csv"`,
    },
  });
}
