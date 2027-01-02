import Link from "next/link";
import { getDb, withTenant } from "@tecler/db";
import { DELIVERY_STATUS, listDeliveries, stillToSend, type DeliveryStatus } from "@tecler/module-pos/deliveries";
import { ButtonForm } from "@/components/form-kit";
import { Card } from "@/components/ui/card";
import { fmtDate } from "@/lib/options";
import { can, requirePermission } from "@/lib/session";
import { closeRestAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function Deliveries({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const closed = (await searchParams).show === "closed";
  const shop = await requirePermission("pos.reports");
  const branchIds = shop.branches.map((b) => b.id);
  const { rows, rest } = await withTenant(getDb(), shop.orgId, async (tx) => ({
    rows: await listDeliveries(tx, { branchIds, open: !closed }),
    rest: closed ? [] : await stillToSend(tx, branchIds),
  }));
  const canDeliver = can(shop, "pos.deliver");
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" });
  const many = shop.branches.length > 1;
  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="font-display text-3xl font-bold">Deliveries</h1>
        <p className="text-sm text-muted">Goods on their way to customers. To start one, open the sale in <Link className="text-teal underline" href="/app/sales">Sales</Link> or <Link className="text-teal underline" href="/app/customers/invoices">Invoices</Link> and choose Deliver.</p>
      </header>
      <nav className="flex gap-4 text-sm">
        <Link className={!closed ? "font-semibold" : "text-teal underline"} href="/app/deliveries">To deliver</Link>
        <Link className={closed ? "font-semibold" : "text-teal underline"} href="/app/deliveries?show=closed">Closed</Link>
      </nav>
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[800px] text-left text-sm">
          <thead className="border-b border-line text-muted">
            <tr><th className="p-3">Note</th><th className="p-3">Deliver on</th><th className="p-3">To</th>{many && <th className="p-3">From</th>}<th className="p-3">Driver</th><th className="p-3">Status</th></tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-muted">{closed ? "No closed deliveries yet." : "Nothing is waiting to be delivered."}</td></tr>}
            {rows.map((d) => {
              const late = !closed && d.deliverOn < today;
              return (
                <tr key={d.id} className="border-b border-line align-top last:border-0">
                  <td className="p-3 font-medium"><Link className="text-teal underline" href={`/app/deliveries/${d.id}`}>{d.number}</Link></td>
                  <td className={late ? "p-3 font-semibold text-red-700" : "p-3"}>{fmtDate(d.deliverOn)}{late ? " · late" : ""}</td>
                  <td className="p-3"><span className="font-medium">{d.deliverTo}</span><br /><span className="text-muted">{d.address}</span></td>
                  {many && <td className="p-3">{d.branch}</td>}
                  <td className="p-3">{[d.driver, d.vehicle].filter(Boolean).join(" · ") || "—"}</td>
                  <td className="p-3">{DELIVERY_STATUS[d.status as DeliveryStatus] ?? d.status}{closed && d.status !== "not_delivered" && !d.hasProof && <><br /><span className="text-muted">No proof yet</span></>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
      {rest.length > 0 && (
        <Card className="flex flex-col gap-3">
          <div>
            <h2 className="font-display text-lg font-bold">Still to send</h2>
            <p className="text-sm text-muted">These customers have only had part of their goods, or the last trip failed.</p>
          </div>
          <ul>
            {rest.map((r) => (
              <li key={r.saleId} className="flex flex-wrap items-center justify-between gap-3 border-t border-line py-3 text-sm">
                <div>
                  <p className="font-medium">{r.deliverTo} <span className="font-normal text-muted">· after {r.lastNumber}</span></p>
                  <p>{r.lines.map((l) => `${l.left} × ${l.name}`).join(", ")}</p>
                </div>
                {canDeliver && (
                  <div className="flex items-start gap-3">
                    <Link className="self-center text-teal underline" href={`/app/deliveries/new?sale=${r.saleId}`}>Deliver the rest</Link>
                    <ButtonForm action={closeRestAction} label="Nothing more to send" hidden={{ saleId: r.saleId }} confirm={`Stop listing the rest of ${r.deliverTo}'s goods? This doesn't refund anything.`} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
