import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { branches, getDb, hasDatabase, orgSettings, organization, withTenant } from "@tecler/db";
import { hasFeature } from "@tecler/module-analytics";
import { refreshForecasts } from "@tecler/module-analytics/server";
import { effectivePlan, type Plan } from "@tecler/platform";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function authorised(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

/** Nightly: rebuild demand forecasts for every branch of every shop whose plan includes them. */
export async function GET(req: Request) {
  if (!authorised(req)) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  if (!hasDatabase()) return NextResponse.json({ error: "no_database" }, { status: 503 });
  const db = getDb();
  const shops = await db.select({ id: organization.id }).from(organization);
  const results: { orgId: string; branches: number; forecasts: number; error?: string }[] = [];
  for (const shop of shops) {
    try {
      const r = await withTenant(db, shop.id, async (tx) => {
        const [settings] = await tx.select({ plan: orgSettings.plan }).from(orgSettings).limit(1);
        const plan = (process.env.TECLER_PLAN_OVERRIDE as Plan | undefined) || effectivePlan(settings?.plan);
        if (!hasFeature(plan, "forecasts")) return { branches: 0, forecasts: 0 };
        const list = await tx.select({ id: branches.id }).from(branches);
        let forecasts = 0;
        for (const b of list) forecasts += (await refreshForecasts(tx, shop.id, b.id)).forecasts;
        return { branches: list.length, forecasts };
      });
      results.push({ orgId: shop.id, ...r });
    } catch (e) {
      results.push({ orgId: shop.id, branches: 0, forecasts: 0, error: e instanceof Error ? e.message : "failed" });
    }
  }
  return NextResponse.json({ shops: results.length, forecasts: results.reduce((s, r) => s + r.forecasts, 0), failed: results.filter((r) => r.error).length });
}
