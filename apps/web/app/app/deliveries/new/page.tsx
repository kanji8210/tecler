import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb, withTenant } from "@tecler/db";
import { saleToDeliver } from "@tecler/module-pos/deliveries";
import { ActionForm, Field } from "@/components/form-kit";
import { Card } from "@/components/ui/card";
import { fmtDateTime } from "@/lib/options";
import { salesAccess } from "@/lib/sales";
import { requirePermission } from "@/lib/session";
import { kes } from "@/lib/utils";
import { createDeliveryAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function NewDelivery({ searchParams }: { searchParams: Promise<{ sale?: string }> }) {
  const { sale: saleId = "" } = await searchParams;
  const shop = await requirePermission("pos.deliver");
  const sale = await withTenant(getDb(), shop.orgId, (tx) => saleToDeliver(tx, saleId, shop.branches.map((b) => b.id)));
  if (!sale || (salesAccess(shop).ownOnly && sale.cashierId !== shop.userId)) notFound();
  const left = sale.lines.filter((l) => l.left > 0);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" });
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <Link href="/app/deliveries" className="text-sm text-teal underline">Back to deliveries</Link>
      <header>
        <h1 className="font-display text-3xl font-bold">New delivery</h1>
        <p className="text-sm text-muted">Sale of {kes(Number(sale.total))} on {fmtDateTime(sale.soldAt)}. The goods already left stock when they were sold, so a delivery doesn&apos;t change it.</p>
      </header>
      <Card>
        {left.length === 0 ? <p className="text-sm">Everything on this sale has already gone out or been refunded.</p> : (
          <ActionForm action={createDeliveryAction} submit="Save delivery note" className="lg:grid-cols-2">
            <input type="hidden" name="saleId" value={sale.id} />
            <Field label="Deliver to" name="deliverTo" required maxLength={160} defaultValue={sale.to.name ?? ""} />
            <Field label="Phone" name="phone" type="tel" maxLength={30} defaultValue={sale.to.phone ?? ""} placeholder="0712 345 678" />
            <Field label="Address or directions" name="address" required maxLength={300} defaultValue={sale.to.address ?? ""} className="sm:col-span-2" />
            <Field label="Deliver on" name="deliverOn" type="date" required defaultValue={today} />
            <Field label="Note for the driver (optional)" name="note" maxLength={500} />
            <Field label="Driver or rider (can be added later)" name="driver" maxLength={120} />
            <Field label="Vehicle number (optional)" name="vehicle" maxLength={40} placeholder="KDA 123A" />
            <h2 className="col-span-full font-display text-lg font-bold">What is going out</h2>
            {left.map((l) => (
              <Field key={l.lineNo} label={`${l.name} (${l.left} of ${l.sold} to send)`} name={`qty_${l.lineNo}`} type="number" min={0} max={l.left} step="any" defaultValue={l.left} />
            ))}
          </ActionForm>
        )}
      </Card>
    </div>
  );
}
