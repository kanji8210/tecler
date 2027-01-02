import { getDb, withTenant } from "@tecler/db";
import { listAudit } from "@tecler/module-settings/server";
import { Card } from "@/components/ui/card";
import { requirePermission } from "@/lib/session";

export const dynamic = "force-dynamic";

const ACTION_LABEL: Record<string, string> = {
  "shop.created": "Created the shop",
  "user.added": "Added a user",
  "user.updated": "Changed a user's access",
  "department.created": "Added a department",
  "integration.saved": "Saved integration settings",
  "integration.enabled": "Switched on an integration",
  "delivery.created": "Made a delivery note",
  "delivery.sent": "Sent a delivery out",
  "delivery.received": "Recorded a delivery as received",
  "delivery.failed": "Marked a delivery as not delivered",
  "delivery.photo_added": "Added a photo to a delivery",
  "delivery.rest_closed": "Stopped waiting for the rest of a delivery",
  "integration.tested": "Tested an integration",
};

export default async function Audit() {
  const shop = await requirePermission("settings.audit");
  const rows = await withTenant(getDb(), shop.orgId, (tx) => listAudit(tx, 300));
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <header>
        <h1 className="font-display text-3xl font-bold">Audit log</h1>
        <p className="text-sm text-muted">Every sensitive change, who made it and when. Entries can&apos;t be edited or deleted.</p>
      </header>
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b border-line text-muted"><tr><th className="p-3">When</th><th className="p-3">Who</th><th className="p-3">What</th><th className="p-3">Details</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={4} className="p-6 text-center text-muted">Nothing yet.</td></tr>}
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-line align-top last:border-0">
                <td className="whitespace-nowrap p-3">{r.at.toLocaleString("en-KE", { timeZone: "Africa/Nairobi", dateStyle: "medium", timeStyle: "short" })}</td>
                <td className="p-3">{r.userName ?? "System"}</td>
                <td className="p-3">{ACTION_LABEL[r.action] ?? r.action}{r.entityId ? <span className="text-muted"> · {r.entity} {r.entityId.slice(0, 12)}</span> : null}</td>
                <td className="max-w-md p-3"><code className="break-words text-xs text-muted">{r.data ? JSON.stringify(r.data) : ""}</code></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
