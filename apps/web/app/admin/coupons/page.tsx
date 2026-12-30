import type { Metadata } from "next";
import { ActionForm, ButtonForm, Field, SelectField } from "@/components/form-kit";
import { Card } from "@/components/ui/card";
import { requireSuperAdmin } from "@/lib/admin";
import { billingDay, dateField, discountText } from "@/lib/billing";
import { listCoupons } from "@/lib/coupons";
import { createCouponAction, toggleCouponAction } from "./actions";

export const metadata: Metadata = { title: "Coupons · Platform admin" };

export default async function Coupons() {
  await requireSuperAdmin();
  const list = await listCoupons();
  const now = new Date();
  const status = (c: (typeof list)[number]) =>
    !c.active ? "Switched off" : c.expiresAt && c.expiresAt <= now ? "Expired" : c.maxShops !== null && c.shops >= c.maxShops ? "Used up" : "Can be used";

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="font-display text-3xl font-bold">Coupons</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">Codes that lower what a shop pays each month. The owner types the code under Settings, Plan and payment.</p>
      </header>

      <Card>
        <h2 className="font-display text-lg font-bold">Make a code</h2>
        <ActionForm action={createCouponAction} submit="Make code" className="mt-4 lg:grid-cols-3">
          <Field label="Code" name="code" required minLength={4} maxLength={20} placeholder="e.g. KARIBU20" autoCapitalize="characters" />
          <Field label="Discount" name="off" type="number" min={1} step={1} required />
          <SelectField label="Discount is in" name="kind" options={[{ value: "percent", label: "Percent" }, { value: "amount", label: "KSh a month" }]} defaultValue="percent" />
          <Field label="Months it lasts (empty for always)" name="months" type="number" min={1} max={60} step={1} />
          <Field label="Shops that can use it (empty for no limit)" name="maxShops" type="number" min={1} step={1} />
          <Field label="Last day to use it (optional)" name="expires" type="date" min={dateField(now)} />
        </ActionForm>
      </Card>

      <Card className="overflow-x-auto p-0">
        {list.length === 0 ? (
          <p className="p-5 text-sm text-muted">No codes yet.</p>
        ) : (
          <table className="w-full min-w-[44rem] text-left text-sm">
            <thead className="border-b border-line bg-mist/60 text-muted">
              <tr>
                <th className="px-5 py-2 font-medium">Code</th>
                <th className="px-3 py-2 font-medium">Discount</th>
                <th className="px-3 py-2 font-medium">Lasts</th>
                <th className="px-3 py-2 font-medium">Shops</th>
                <th className="px-3 py-2 font-medium">Last day</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-5 py-2"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {list.map((c) => (
                <tr key={c.id} className="border-b border-line last:border-0">
                  <td className="px-5 py-3 font-semibold">{c.code}</td>
                  <td className="px-3 py-3">{discountText(c)}</td>
                  <td className="px-3 py-3">{c.months === null ? "Always" : `${c.months} ${c.months === 1 ? "month" : "months"}`}</td>
                  <td className="px-3 py-3 tabular-nums">{c.shops}{c.maxShops === null ? "" : ` of ${c.maxShops}`}</td>
                  <td className="px-3 py-3">{c.expiresAt ? billingDay(c.expiresAt) : "None"}</td>
                  <td className="px-3 py-3 text-muted">{status(c)}</td>
                  <td className="px-5 py-3 text-right">
                    <ButtonForm
                      action={toggleCouponAction}
                      label={c.active ? "Switch off" : "Switch on"}
                      hidden={{ id: c.id, active: String(!c.active) }}
                      confirm={c.active ? `Switch ${c.code} off? New shops can't use it. Shops already on it keep their discount.` : undefined}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
