import { getDb, withTenant } from "@tecler/db";
import { listDepartments, listStaff } from "@tecler/module-settings/server";
import { Card } from "@/components/ui/card";
import { requirePermission } from "@/lib/session";
import { DepartmentForm } from "./department-form";

export const dynamic = "force-dynamic";

export default async function Departments() {
  const shop = await requirePermission("settings.departments");
  const { deps, people } = await withTenant(getDb(), shop.orgId, async (tx) => ({ deps: await listDepartments(tx), people: await listStaff(tx, shop.orgId) }));
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <header>
        <h1 className="font-display text-3xl font-bold">Departments</h1>
        <p className="text-sm text-muted">Group your people the way the shop works. Departments can sit inside each other.</p>
      </header>
      <Card><DepartmentForm departments={deps.map((d) => ({ id: d.id, name: d.fullName }))} people={people.map((p) => ({ id: p.userId, name: p.name }))} /></Card>
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[520px] text-left text-sm">
          <thead className="border-b border-line text-muted"><tr><th className="p-3">Department</th><th className="p-3">Manager</th><th className="p-3 text-right">People</th></tr></thead>
          <tbody>
            {deps.map((d) => (
              <tr key={d.id} className="border-b border-line last:border-0">
                <td className="p-3 font-medium">{d.fullName}</td>
                <td className="p-3">{d.managerName ?? "—"}</td>
                <td className="p-3 text-right">{d.people}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
