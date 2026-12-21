import Link from "next/link";
import { getDb, withTenant } from "@tecler/db";
import { deviceHealth, listDevices, type DeviceHealth } from "@tecler/module-pos/devices";
import { ActionForm, ButtonForm, Field } from "@/components/form-kit";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { requirePermission } from "@/lib/session";
import { renameDeviceAction, revokeDeviceAction } from "./actions";

export const dynamic = "force-dynamic";

const HEALTH: Record<DeviceHealth, { label: string; tone: string }> = {
  ok: { label: "Up to date", tone: "bg-teal/10 text-teal" },
  behind: { label: "Sales waiting", tone: "bg-amber/25 text-ink" },
  stale: { label: "Not seen for a day", tone: "bg-amber/25 text-ink" },
  failing: { label: "Sales turned down", tone: "bg-red-100 text-red-900" },
  never: { label: "Never synced", tone: "bg-mist text-muted" },
  revoked: { label: "Removed", tone: "bg-mist text-muted" },
};

const PLATFORM: Record<string, string> = { android: "Android", ios: "iPhone or iPad", windows: "Windows", mac: "Mac", linux: "Linux", other: "Other" };

function when(d: Date | null) {
  if (!d) return "Never";
  const s = Math.round((Date.now() - d.getTime()) / 1000);
  if (s < 90) return "Just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return d.toLocaleString("en-KE", { timeZone: "Africa/Nairobi", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** Every till in the shop: when it last synced, what it still holds, and a way to remove a lost one. */
export default async function Devices() {
  const shop = await requirePermission("settings.devices");
  const devices = await withTenant(getDb(), shop.orgId, (tx) => listDevices(tx));
  const now = new Date();
  const waiting = devices.filter((d) => !d.revokedAt).reduce((n, d) => n + d.pendingSales, 0);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold">Tills</h1>
          <p className="text-sm text-muted">Each phone, tablet or computer that sells. Tills keep selling offline and send their sales when they&apos;re back online. {waiting > 0 ? `${waiting} sale${waiting === 1 ? " is" : "s are"} waiting on tills right now.` : "No sales are waiting on any till."}</p>
        </div>
        <Button asChild><Link href="/till/setup">Set up this device</Link></Button>
      </header>

      {devices.length === 0 ? (
        <Card>
          <p className="font-semibold">No tills yet.</p>
          <p className="mt-1 text-sm text-muted">On each device you sell from, open TECLER, sign in and go to <strong>Set up this device</strong>. It downloads your products so the till works offline.</p>
        </Card>
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-line text-muted">
              <tr><th className="p-3">Till</th><th className="p-3">Branch</th><th className="p-3">Status</th><th className="p-3">Last synced</th><th className="p-3 text-right">Waiting</th><th className="p-3 text-right">Turned down</th><th className="p-3"><span className="sr-only">Actions</span></th></tr>
            </thead>
            <tbody>
              {devices.map((d) => {
                const h = HEALTH[deviceHealth(d, now)];
                return (
                  <tr key={d.id} className="border-b border-line align-top last:border-0">
                    <td className="p-3">
                      <p className="font-medium">{d.name}</p>
                      <p className="text-xs text-muted">{[PLATFORM[d.platform ?? ""] ?? null, d.installed ? "installed app" : "browser", d.lastSeenByName ? `last used by ${d.lastSeenByName}` : null].filter(Boolean).join(" · ")}</p>
                      <details className="mt-1">
                        <summary className="cursor-pointer text-xs text-teal">Rename</summary>
                        <ActionForm action={renameDeviceAction} submit="Save" className="mt-2 sm:grid-cols-2 lg:grid-cols-2" resetOnOk={false}>
                          <input type="hidden" name="deviceId" value={d.id} />
                          <Field label="Name" name="name" defaultValue={d.name} required maxLength={60} />
                        </ActionForm>
                      </details>
                    </td>
                    <td className="p-3">{d.branchName ?? "—"}</td>
                    <td className="p-3"><span className={`rounded px-2 py-0.5 text-xs font-semibold ${h.tone}`}>{h.label}</span></td>
                    <td className="p-3">{when(d.lastSyncAt)}</td>
                    <td className="p-3 text-right">{d.pendingSales}{d.pendingSales > 0 && d.oldestPendingAt ? <span className="block text-xs text-muted">oldest {when(d.oldestPendingAt).toLowerCase()}</span> : null}</td>
                    <td className="p-3 text-right">{d.failedSales}</td>
                    <td className="p-3 text-right">
                      {d.revokedAt ? (
                        <ButtonForm action={revokeDeviceAction} label="Allow again" hidden={{ deviceId: d.id, revoke: "0" }} />
                      ) : (
                        <ButtonForm action={revokeDeviceAction} label="Remove" hidden={{ deviceId: d.id, revoke: "1" }} confirm={`Remove ${d.name}? It will stop sending and receiving shop data.${d.pendingSales > 0 ? ` Its ${d.pendingSales} unsent sale${d.pendingSales === 1 ? "" : "s"} will stay on the device until you allow it again.` : ""}`} />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
      <p className="text-xs text-muted">A till shows &quot;Sales waiting&quot; when sales have been on it for over 30 minutes, usually because it&apos;s offline. Remove a till that is lost or stolen; anyone holding it can no longer get your prices or send sales.</p>
    </div>
  );
}
