import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb, withTenant } from "@tecler/db";
import { ROLE_PRESETS } from "@tecler/platform";
import { getStaff, listDepartments } from "@tecler/module-settings/server";
import { requirePermission } from "@/lib/session";
import { updateUserAction } from "../../actions";
import { formOptions } from "../../data";
import { StaffForm } from "../../staff-form";

export const dynamic = "force-dynamic";

export default async function EditUser({ params, searchParams }: { params: Promise<{ userId: string }>; searchParams: Promise<{ saved?: string }> }) {
  const shop = await requirePermission("settings.users");
  const { userId } = await params;
  const { saved } = await searchParams;
  const { person, departments } = await withTenant(getDb(), shop.orgId, async (tx) => ({
    person: await getStaff(tx, shop.orgId, userId),
    departments: await listDepartments(tx),
  }));
  if (!person) notFound();
  const p = person.profile;
  const opts = formOptions(shop);
  // A manager viewing an owner sees the owner role too, read-only through checkChange.
  const roles = opts.roles.some((r) => r.id === person.role)
    ? opts.roles
    : [{ id: person.role, label: ROLE_PRESETS[person.role].label, description: ROLE_PRESETS[person.role].description, limits: ROLE_PRESETS[person.role].limits }, ...opts.roles];

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <Link href="/app/settings/users" className="text-sm text-teal underline">← Users</Link>
      <header>
        <h1 className="font-display text-3xl font-bold">{person.name}</h1>
        <p className="text-sm text-muted">{person.email}</p>
      </header>
      {saved && <p role="status" className="rounded-lg bg-teal/10 p-3 text-sm text-teal-deep">User added. Share their email and temporary password with them.</p>}
      <StaffForm
        action={updateUserAction.bind(null, userId)}
        isNew={false}
        {...opts}
        roles={roles}
        departments={departments.map((d) => ({ id: d.id, name: d.fullName }))}
        branches={shop.branches}
        initial={{
          role: person.role,
          departmentId: p?.departmentId ?? "",
          jobTitle: p?.jobTitle ?? "",
          phone: p?.phone ?? "",
          allBranches: p?.allBranches ?? false,
          branchIds: person.access.branchIds,
          overrides: person.access.overrides,
          discountMaxPct: p?.discountMaxPct ?? "",
          refundMax: p?.refundMax ?? "",
          active: p?.active ?? true,
          hasPin: Boolean(p?.pinHash),
        }}
      />
    </div>
  );
}
