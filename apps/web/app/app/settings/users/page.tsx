import Link from "next/link";
import { UserPlus } from "lucide-react";
import { getDb, withTenant } from "@tecler/db";
import { PLAN_LIMITS, ROLE_PRESETS } from "@tecler/platform";
import { listStaff } from "@tecler/module-settings/server";
import { Card } from "@/components/ui/card";
import { requirePermission } from "@/lib/session";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function Users() {
  const shop = await requirePermission("settings.users");
  const people = await withTenant(getDb(), shop.orgId, (tx) => listStaff(tx, shop.orgId));
  const staffCount = people.filter((p) => p.role !== "owner").length;
  const limit = PLAN_LIMITS[shop.plan].staff;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold">Users</h1>
          <p className="text-sm text-muted">{staffCount} staff{Number.isFinite(limit) ? ` of ${limit} on your plan` : ""} · owners are not counted</p>
        </div>
        <Link href="/app/settings/users/new" className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-teal px-4 text-sm font-semibold text-white hover:bg-teal-deep">
          <UserPlus size={16} aria-hidden="true" /> Add user
        </Link>
      </header>
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="border-b border-line text-muted">
            <tr><th className="p-3">Name</th><th className="p-3">Role</th><th className="p-3">Department</th><th className="p-3">Branches</th><th className="p-3">Till PIN</th><th className="p-3">Status</th></tr>
          </thead>
          <tbody>
            {people.map((p) => (
              <tr key={p.userId} className="border-b border-line last:border-0 hover:bg-mist/50">
                <td className="p-3">
                  <Link href={`/app/settings/users/${p.userId}`} className="font-medium text-teal-deep underline-offset-2 hover:underline">{p.name}</Link>
                  <p className="text-xs text-muted">{p.email}{p.jobTitle ? ` · ${p.jobTitle}` : ""}</p>
                </td>
                <td className="p-3">{ROLE_PRESETS[p.role]?.label ?? p.role}</td>
                <td className="p-3">{p.department ?? "—"}</td>
                <td className="p-3">{p.branches.join(", ") || "None"}</td>
                <td className="p-3">{p.role === "owner" ? "—" : p.hasPin ? "Set" : "Not set"}</td>
                <td className="p-3"><span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", p.active ? "bg-teal/10 text-teal-deep" : "bg-line text-muted")}>{p.active ? "Active" : "Off"}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
