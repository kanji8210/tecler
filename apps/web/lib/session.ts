import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Plan, Role } from "@tecler/platform";
import { and, branches, eq, getDb, hasDatabase, member, orgSettings, withTenant } from "@tecler/db";
import { getAuth } from "./auth";

export interface ShopContext {
  userId: string;
  userName: string;
  orgId: string;
  role: Role;
  plan: Plan;
  enabledModules: string[];
  branchId: string;
}

/** The signed-in user and their active shop, or a redirect to sign in / onboarding. */
export async function requireShop(): Promise<ShopContext> {
  if (!hasDatabase()) redirect("/setup");
  const auth = getAuth();
  const s = await auth.api.getSession({ headers: await headers() });
  if (!s) redirect("/sign-in");
  const orgId = s.session.activeOrganizationId;
  if (!orgId) redirect("/onboarding");

  const db = getDb();
  const [m] = await db
    .select({ role: member.role })
    .from(member)
    .where(and(eq(member.organizationId, orgId), eq(member.userId, s.user.id)))
    .limit(1);
  if (!m) redirect("/onboarding");

  return withTenant(db, orgId, async (tx) => {
    const [settings] = await tx.select().from(orgSettings).limit(1);
    const [branch] = await tx.select({ id: branches.id }).from(branches).orderBy(branches.createdAt).limit(1);
    return {
      userId: s.user.id,
      userName: s.user.name,
      orgId,
      role: m.role as Role,
      plan: (settings?.plan ?? "duka") as Plan,
      enabledModules: settings?.enabledModules ?? ["pos", "inventory"],
      branchId: branch?.id ?? "",
    };
  });
}
