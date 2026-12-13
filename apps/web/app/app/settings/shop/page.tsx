import { getDb, withTenant } from "@tecler/db";
import { getShopProfile, listBranchesFull } from "@tecler/module-settings/server";
import { Card } from "@/components/ui/card";
import { ActionForm, Field } from "@/components/form-kit";
import { can, requirePermission } from "@/lib/session";
import { addBranchAction, saveShopProfileAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function ShopProfile() {
  const shop = await requirePermission("settings.company");
  const { p, branchRows } = await withTenant(getDb(), shop.orgId, async (tx) => ({ p: await getShopProfile(tx), branchRows: await listBranchesFull(tx) }));
  const missing = [!p?.kraPin && "KRA PIN", !p?.phone && "phone", !p?.address && "address"].filter(Boolean);
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <header>
        <h1 className="font-display text-3xl font-bold">Shop profile</h1>
        <p className="text-sm text-muted">Your business registration details. They print on receipts, invoices, purchase orders and every other document.</p>
      </header>
      {missing.length > 0 && <p role="status" className="rounded-xl bg-amber/20 px-4 py-3 text-sm">Add your {missing.join(", ")} so documents are complete. KRA needs the PIN on tax invoices.</p>}
      <Card>
        <ActionForm action={saveShopProfileAction} submit="Save details" resetOnOk={false} className="lg:grid-cols-3">
          <Field label="Shop name (on the sign)" name="name" required defaultValue={shop.shopName} />
          <Field label="Registered business name" name="legalName" defaultValue={p?.legalName ?? ""} placeholder="As on your certificate" />
          <Field label="KRA PIN" name="kraPin" defaultValue={p?.kraPin ?? ""} placeholder="P051234567X" />
          <Field label="Phone" name="phone" defaultValue={p?.phone ?? ""} inputMode="tel" />
          <Field label="Email" name="email" type="email" defaultValue={p?.email ?? ""} />
          <Field label="Physical address" name="address" defaultValue={p?.address ?? ""} placeholder="Building, street, town" />
          <Field label="Receipt footer" name="receiptFooter" defaultValue={p?.receiptFooter ?? ""} placeholder="Asante! Goods once sold are not returnable." className="lg:col-span-2" />
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="vatRegistered" defaultChecked={p?.vatRegistered ?? false} /> Registered for VAT</label>
        </ActionForm>
      </Card>
      <Card>
        <h2 className="mb-4 font-display text-lg font-bold">Branches</h2>
        <ul className="mb-4 divide-y divide-line text-sm">
          {branchRows.map((b) => <li key={b.id} className="flex justify-between py-2"><span className="font-medium">{b.name}</span><span className="text-muted">KRA branch {b.etimsBranchId}</span></li>)}
        </ul>
        {can(shop, "settings.branches") && (
          <ActionForm action={addBranchAction} submit="Add branch" className="lg:grid-cols-3">
            <Field label="Branch name" name="name" required placeholder="e.g. Thika Road branch" />
            <Field label="KRA branch id" name="etimsBranchId" defaultValue={String(branchRows.length).padStart(2, "0")} pattern="\d{2}" />
          </ActionForm>
        )}
      </Card>
    </div>
  );
}
