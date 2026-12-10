import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { and, branches, eq, getDb, hasDatabase, member, withTenant } from "@tecler/db";
import { listProducts, stockLevels } from "@tecler/module-inventory/server";
import { getAuth } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Everything a till needs to sell offline: branch, products, prices and stock. */
export async function GET() {
  if (!hasDatabase()) return NextResponse.json({ error: "no_database" }, { status: 503 });
  const s = await getAuth().api.getSession({ headers: await headers() });
  const orgId = s?.session.activeOrganizationId;
  if (!s || !orgId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const db = getDb();
  const [m] = await db.select().from(member).where(and(eq(member.organizationId, orgId), eq(member.userId, s.user.id))).limit(1);
  if (!m) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const data = await withTenant(db, orgId, async (tx) => {
    const [branch] = await tx.select().from(branches).orderBy(branches.createdAt).limit(1);
    const products = await listProducts(tx);
    const levels = branch ? await stockLevels(tx, branch.id) : new Map<string, number>();
    return {
      branchId: branch?.id ?? null,
      products: products.map((p) => ({
        id: p.id,
        name: p.name,
        barcode: p.barcode,
        itemCode: p.itemCode ?? "",
        classCode: p.classCode ?? "",
        taxType: p.taxType,
        unit: p.unit,
        unitPrice: Number(p.unitPrice),
        onHand: levels.get(p.id) ?? 0,
      })),
    };
  });
  return NextResponse.json({ ...data, cashier: s.user.name, syncedAt: new Date().toISOString() });
}
