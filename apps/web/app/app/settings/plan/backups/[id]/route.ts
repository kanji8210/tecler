import { NextResponse } from "next/server";
import { getDb, withTenant } from "@tecler/db";
import { audit } from "@tecler/module-settings/server";
import { readFile } from "@/lib/backup-storage";
import { findBackup } from "@/lib/backups";
import { dateField } from "@/lib/billing";
import { can, loadShop } from "@/lib/session";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Downloads one of the shop's own copies. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const shop = await loadShop();
  if (typeof shop === "string") return NextResponse.json({ error: shop }, { status: 401 });
  if (!can(shop, "settings.billing")) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { id } = await params;
  const copy = /^[0-9a-f-]{36}$/i.test(id) ? await findBackup(shop.orgId, id) : null;
  const stream = copy?.path ? await readFile(copy.path) : null;
  if (!copy || !stream) return new NextResponse("This copy isn't available any more.", { status: 404 });
  await withTenant(getDb(), shop.orgId, (tx) => audit(tx, { orgId: shop.orgId, userId: shop.userId, action: "backup.downloaded", entity: "backup", entityId: id, data: null }));
  return new NextResponse(stream, {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="tecler-backup-${dateField(copy.createdAt)}.zip"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
