"use server";
import { revalidatePath } from "next/cache";
import { getDb, withTenant } from "@tecler/db";
import { DeviceError, renameDevice, setDeviceRevoked } from "@tecler/module-pos/devices";
import { audit } from "@tecler/module-settings/server";
import { requirePermission } from "@/lib/session";

export interface DeviceActionState { error?: string; ok?: string }

/** Rename a till from the back office. */
export async function renameDeviceAction(_: DeviceActionState, form: FormData): Promise<DeviceActionState> {
  const shop = await requirePermission("settings.devices");
  const id = String(form.get("deviceId") ?? "");
  const name = form.get("name");
  try {
    await withTenant(getDb(), shop.orgId, async (tx) => {
      await renameDevice(tx, id, name);
      await audit(tx, { orgId: shop.orgId, userId: shop.userId, action: "device.renamed", entity: "device", entityId: id, data: { name } });
    });
  } catch (e) {
    if (e instanceof DeviceError) return { error: e.message };
    throw e;
  }
  revalidatePath("/app/settings/devices");
  return { ok: "Saved" };
}

/** Stop a lost or stolen device syncing, or allow it again. */
export async function revokeDeviceAction(_: DeviceActionState, form: FormData): Promise<DeviceActionState> {
  const shop = await requirePermission("settings.devices");
  const id = String(form.get("deviceId") ?? "");
  const revoke = form.get("revoke") === "1";
  try {
    await withTenant(getDb(), shop.orgId, async (tx) => {
      const d = await setDeviceRevoked(tx, id, revoke, shop.userId);
      await audit(tx, { orgId: shop.orgId, userId: shop.userId, action: revoke ? "device.revoked" : "device.restored", entity: "device", entityId: id, data: { name: d.name } });
    });
  } catch (e) {
    if (e instanceof DeviceError) return { error: e.message };
    throw e;
  }
  revalidatePath("/app/settings/devices");
  return { ok: revoke ? "Removed" : "Allowed again" };
}
