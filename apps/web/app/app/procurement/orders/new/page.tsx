import { getDb, withTenant } from "@tecler/db";
import { listSuppliers } from "@tecler/module-procurement/server";
import { Card } from "@/components/ui/card";
import { ActionForm, Field, SelectField } from "@/components/form-kit";
import { LinesEditor } from "@/components/lines-editor";
import { productOptions } from "@/lib/options";
import { requirePermission } from "@/lib/session";
import { createOrderAction } from "../../actions";

export const dynamic = "force-dynamic";

export default async function NewOrder() {
  const shop = await requirePermission("procurement.order");
  const { sups, prods } = await withTenant(getDb(), shop.orgId, async (tx) => ({ sups: await listSuppliers(tx), prods: await productOptions(tx, shop.branchId) }));
  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-display text-3xl font-bold">New purchase order</h1>
      {sups.length === 0 ? (
        <Card><p className="text-sm">Register a supplier first under <a className="text-teal underline" href="/app/procurement/suppliers">Suppliers</a>.</p></Card>
      ) : (
        <Card>
          <ActionForm action={createOrderAction} submit="Save order" resetOnOk={false}>
            <SelectField label="Supplier" name="supplierId" required options={sups.map((s) => ({ value: s.id, label: s.name }))} placeholder="Choose" />
            <SelectField label="Deliver to" name="branchId" defaultValue={shop.branchId} options={shop.branches.map((b) => ({ value: b.id, label: b.name }))} />
            <Field label="Expected on" name="expectedAt" type="date" />
            <Field label="Note to supplier" name="note" />
            <LinesEditor products={prods} />
          </ActionForm>
        </Card>
      )}
    </div>
  );
}
