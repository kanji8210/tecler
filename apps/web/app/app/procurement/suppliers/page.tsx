import Link from "next/link";
import { getDb, withTenant } from "@tecler/db";
import { listSuppliers } from "@tecler/module-procurement/server";
import { Card } from "@/components/ui/card";
import { ActionForm, Field } from "@/components/form-kit";
import { kes } from "@/lib/utils";
import { can, requirePermission } from "@/lib/session";
import { addSupplierAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function Suppliers() {
  const shop = await requirePermission("procurement.view");
  const rows = await withTenant(getDb(), shop.orgId, (tx) => listSuppliers(tx));
  const showMoney = can(shop, "procurement.view_cost");
  const showOwed = can(shop, "procurement.payables");
  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="font-display text-3xl font-bold">Suppliers</h1>
        <p className="text-sm text-muted">Everyone you buy from, with their KRA PIN and payment terms.</p>
      </header>
      {can(shop, "procurement.suppliers") && (
        <Card>
          <h2 className="mb-4 font-display text-lg font-bold">Register a supplier</h2>
          <ActionForm action={addSupplierAction} submit="Register supplier">
            <Field label="Business name" name="name" required className="sm:col-span-2" placeholder="e.g. Bidco Distributors" />
            <Field label="Contact person" name="contactName" />
            <Field label="Phone" name="phone" inputMode="tel" placeholder="0712 345 678" />
            <Field label="Email" name="email" type="email" />
            <Field label="KRA PIN" name="kraPin" placeholder="P051234567X" />
            <Field label="Pays after (days)" name="paymentTermsDays" type="number" min="0" defaultValue="0" />
            <Field label="Address" name="address" className="sm:col-span-2" />
          </ActionForm>
        </Card>
      )}
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b border-line text-muted">
            <tr><th className="p-3">Supplier</th><th className="p-3">Contact</th><th className="p-3">KRA PIN</th><th className="p-3">Terms</th><th className="p-3 text-right">Open orders</th>{showMoney && <><th className="p-3 text-right">Bought</th><th className="p-3 text-right">Awaiting credit</th></>}{showOwed && <th className="p-3 text-right">You owe</th>}</tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={8} className="p-6 text-center text-muted">No suppliers yet.</td></tr>}
            {rows.map((s) => (
              <tr key={s.id} className="border-b border-line last:border-0">
                <td className="p-3 font-medium">{s.name}</td>
                <td className="p-3">{[s.contactName, s.phone].filter(Boolean).join(" · ") || "—"}</td>
                <td className="p-3">{s.kraPin ?? "—"}</td>
                <td className="p-3">{s.paymentTermsDays ? `${s.paymentTermsDays} days` : "Cash"}</td>
                <td className="p-3 text-right">{s.openOrders}</td>
                {showMoney && <><td className="p-3 text-right">{kes(Number(s.purchased))}</td><td className="p-3 text-right">{Number(s.awaitingCredit) ? kes(Number(s.awaitingCredit)) : "—"}</td></>}
                {showOwed && <td className="p-3 text-right"><Link className="text-teal underline" target="_blank" href={`/print/supplier-statement/${s.id}`}>{kes(Number(s.owed))}</Link></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
