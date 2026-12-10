import Link from "next/link";
import { getDb, withTenant } from "@tecler/db";
import { listDepartments } from "@tecler/module-settings/server";
import { requirePermission } from "@/lib/session";
import { createUserAction } from "../../actions";
import { formOptions } from "../../data";
import { StaffForm } from "../../staff-form";

export const dynamic = "force-dynamic";

export default async function NewUser() {
  const shop = await requirePermission("settings.users");
  const departments = await withTenant(getDb(), shop.orgId, (tx) => listDepartments(tx));
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <Link href="/app/settings/users" className="text-sm text-teal underline">← Users</Link>
      <h1 className="font-display text-3xl font-bold">Add user</h1>
      <StaffForm action={createUserAction} isNew departments={departments.map((d) => ({ id: d.id, name: d.fullName }))} branches={shop.branches} {...formOptions(shop)} />
    </div>
  );
}
