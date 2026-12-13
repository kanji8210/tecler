import { getDb, withTenant } from "@tecler/db";
import { listCustomers } from "@tecler/module-crm/server";
import { Card } from "@/components/ui/card";
import { ActionForm, Field } from "@/components/form-kit";
import { Input } from "@/components/ui/input";
import { fmtDate } from "@/lib/options";
import { kes } from "@/lib/utils";
import { can, requirePermission } from "@/lib/session";
import { addCustomerAction } from "./actions";

export const dynamic = "force-dynamic";

const showPhone = (p: string | null) => (p ? `0${p.slice(3, 6)} ${p.slice(6, 9)} ${p.slice(9)}` : "—");

export default async function Customers({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const shop = await requirePermission("crm.view");
  const rows = await withTenant(getDb(), shop.orgId, (tx) => listCustomers(tx, q?.trim() || undefined));
  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="font-display text-3xl font-bold">Customers</h1>
        <p className="text-sm text-muted">Register regulars and businesses that need a KRA PIN on their invoice or a delivery note.</p>
      </header>
      {can(shop, "crm.edit") && (
        <Card>
          <h2 className="mb-4 font-display text-lg font-bold">Register a customer</h2>
          <ActionForm action={addCustomerAction} submit="Register customer">
            <Field label="Name" name="name" required className="sm:col-span-2" />
            <Field label="Phone" name="phone" inputMode="tel" placeholder="0712 345 678" />
            <Field label="KRA PIN" name="kraPin" placeholder="For tax invoices" />
            <Field label="Email" name="email" type="email" />
            <Field label="Address" name="address" />
            {can(shop, "crm.credit") && <Field label="Credit limit (KES)" name="creditLimit" type="number" min="0" step="1" />}
          </ActionForm>
        </Card>
      )}
      <form className="flex max-w-md gap-2"><Input name="q" defaultValue={q} placeholder="Search name, phone or KRA PIN" aria-label="Search customers" /></form>
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b border-line text-muted"><tr><th className="p-3">Name</th><th className="p-3">Phone</th><th className="p-3">KRA PIN</th><th className="p-3">Credit limit</th><th className="p-3">Since</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={5} className="p-6 text-center text-muted">{q ? "No match." : "No customers registered yet."}</td></tr>}
            {rows.map((c) => (
              <tr key={c.id} className="border-b border-line last:border-0">
                <td className="p-3 font-medium">{c.name}</td>
                <td className="p-3">{showPhone(c.phone)}</td>
                <td className="p-3">{c.kraPin ?? "—"}</td>
                <td className="p-3">{c.creditLimit ? kes(Number(c.creditLimit)) : "—"}</td>
                <td className="p-3">{fmtDate(c.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
