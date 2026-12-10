import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { and, eq, getDb, hasDatabase, member, withTenant } from "@tecler/db";
import { syncPushBody } from "@tecler/module-pos";
import { recordSale } from "@tecler/module-pos/server";
import { getAuth } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * Tills push sales queued while offline. Each sale is recorded in its own
 * transaction and is idempotent by id, so retries are always safe.
 */
export async function POST(req: Request) {
  if (!hasDatabase()) return NextResponse.json({ error: "no_database" }, { status: 503 });
  const s = await getAuth().api.getSession({ headers: await headers() });
  const orgId = s?.session.activeOrganizationId;
  if (!s || !orgId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const db = getDb();
  const [m] = await db.select().from(member).where(and(eq(member.organizationId, orgId), eq(member.userId, s.user.id))).limit(1);
  if (!m) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const parsed = syncPushBody.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: "invalid", issues: parsed.error.issues }, { status: 400 });

  const results = [];
  for (const sale of parsed.data.sales) {
    try {
      results.push(await withTenant(db, orgId, (tx) => recordSale(tx, orgId, parsed.data.deviceId, sale, s.user.id)));
    } catch (e) {
      results.push({ id: sale.id, status: "error" as const, error: e instanceof Error ? e.message : "failed" });
    }
  }
  return NextResponse.json({ results });
}
