import { NextResponse } from "next/server";
import { hasDatabase } from "@tecler/db";
import { backupsReady } from "@/lib/backup-storage";
import { runNightlyBackups } from "@/lib/backups";
import { authorised } from "@/lib/cron";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Nightly: a copy of every shop on the plan with backup, and the end of copies older than 30 days. */
export async function GET(req: Request) {
  if (!authorised(req)) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  if (!hasDatabase()) return NextResponse.json({ error: "no_database" }, { status: 503 });
  if (!backupsReady()) return NextResponse.json({ skipped: "no_storage" });
  const result = await runNightlyBackups();
  // A failed night shows up as a failed job, not a quiet success.
  return NextResponse.json(result, { status: result.failed || result.notReached ? 500 : 200 });
}
