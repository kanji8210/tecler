import { NextResponse, type NextRequest } from "next/server";
import { getDb, withTenant } from "@tecler/db";
import { audit } from "@tecler/module-settings/server";
import { ROLE_PRESETS } from "@tecler/platform";
import { ACT_AS_COOKIE, actingRole, homeFor } from "@/lib/act-as";
import { loadShop } from "@/lib/session";

/**
 * Switch to working as a lower role, or back to your own (empty `role`).
 * A form post from the back office or the till; answers with a redirect to
 * where that role works. Each switch goes to the shop's audit log.
 */
export async function POST(req: NextRequest) {
  const shop = await loadShop();
  if (typeof shop === "string") return NextResponse.redirect(new URL("/sign-in", req.url), 303);
  const requested = String((await req.formData()).get("role") ?? "");
  const next = actingRole(shop.realRole, requested);
  if (requested && !next) {
    return NextResponse.redirect(new URL("/app?denied=1", req.url), 303);
  }
  const role = next ?? shop.realRole;
  const res = NextResponse.redirect(new URL(homeFor(role), req.url), 303);
  if (next) {
    // Ends with the browser session, so nobody stays switched by accident on a shared device.
    res.cookies.set(ACT_AS_COOKIE, next, { httpOnly: true, sameSite: "lax", secure: req.nextUrl.protocol === "https:", path: "/" });
  } else {
    res.cookies.delete(ACT_AS_COOKIE);
  }
  if ((shop.actingAs ?? null) !== (next ?? null)) {
    await withTenant(getDb(), shop.orgId, (tx) =>
      audit(tx, {
        orgId: shop.orgId,
        userId: shop.userId,
        action: next ? "role.switch" : "role.switch_back",
        entity: "user",
        entityId: shop.userId,
        data: { from: ROLE_PRESETS[shop.role].label, to: ROLE_PRESETS[role].label },
      }),
    );
  }
  return res;
}
