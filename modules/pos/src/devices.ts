/**
 * Tills and other devices that sell offline.
 *
 * A device makes its own id the first time it opens the till and keeps it in its
 * local database. Registering ties that id to the shop and a branch. Each sync then
 * checks in with how many sales the device still holds, so the back office can show
 * which tills are up to date and which have stopped syncing. Revoking a device (a
 * lost or stolen phone) stops it pushing or pulling shop data.
 */
import { and, asc, branches, devices, eq, sql, user, type TenantTx } from "@tecler/db";
import { z } from "zod";

export class DeviceError extends Error {}

export const PLATFORMS = ["android", "ios", "windows", "mac", "linux", "other"] as const;
export type Platform = (typeof PLATFORMS)[number];

export const deviceIdSchema = z.string().uuid("This device's id isn't valid");

export const registerDeviceInput = z.object({
  deviceId: deviceIdSchema,
  name: z.string().trim().min(1, "Give this till a name").max(60, "Keep the name under 60 characters"),
  branchId: z.string().uuid("Pick a branch"),
  platform: z.enum(PLATFORMS).optional().nullable(),
  installed: z.boolean().optional(),
  appVersion: z.string().max(40).optional().nullable(),
});
export type RegisterDeviceInput = z.infer<typeof registerDeviceInput>;

/** What a device reports each time it syncs. */
export const deviceStatus = z.object({
  pending: z.number().int().nonnegative().max(1_000_000),
  failed: z.number().int().nonnegative().max(1_000_000),
  oldestPendingAt: z.string().datetime().optional().nullable(),
  installed: z.boolean().optional(),
  appVersion: z.string().max(40).optional().nullable(),
});
export type DeviceStatus = z.infer<typeof deviceStatus>;

export interface DeviceRow {
  id: string;
  name: string;
  branchId: string;
  branchName: string | null;
  platform: string | null;
  installed: boolean;
  appVersion: string | null;
  registeredAt: Date;
  registeredByName: string | null;
  lastSeenAt: Date | null;
  lastSeenByName: string | null;
  lastSyncAt: Date | null;
  pendingSales: number;
  failedSales: number;
  oldestPendingAt: Date | null;
  revokedAt: Date | null;
}

export type DeviceHealth = "ok" | "behind" | "stale" | "failing" | "never" | "revoked";

/**
 * How a device is doing, for the back office list:
 * revoked; never synced; failing (sales the server turned down); stale (not seen
 * for a day); behind (sales waiting for more than 30 minutes); otherwise ok.
 */
export function deviceHealth(d: Pick<DeviceRow, "revokedAt" | "lastSeenAt" | "failedSales" | "pendingSales" | "oldestPendingAt">, now = new Date()): DeviceHealth {
  if (d.revokedAt) return "revoked";
  if (!d.lastSeenAt) return "never";
  if (d.failedSales > 0) return "failing";
  if (now.getTime() - d.lastSeenAt.getTime() > 24 * 3600_000) return "stale";
  if (d.pendingSales > 0 && d.oldestPendingAt && now.getTime() - d.oldestPendingAt.getTime() > 30 * 60_000) return "behind";
  return "ok";
}

/** Register a device, or move an existing one to a new name or branch. Revoked devices stay revoked. */
export async function registerDevice(tx: TenantTx, orgId: string, userId: string, raw: unknown) {
  const input = registerDeviceInput.parse(raw);
  const [branch] = await tx.select({ id: branches.id }).from(branches).where(eq(branches.id, input.branchId)).limit(1);
  if (!branch) throw new DeviceError("That branch isn't in this shop.");
  const [existing] = await tx.select().from(devices).where(eq(devices.id, input.deviceId)).limit(1);
  if (existing?.revokedAt) throw new DeviceError("This device was removed from the shop. Ask the owner to allow it again.");

  const now = new Date();
  const values = {
    name: input.name,
    branchId: input.branchId,
    platform: input.platform ?? existing?.platform ?? null,
    installed: input.installed ?? existing?.installed ?? false,
    appVersion: input.appVersion ?? existing?.appVersion ?? null,
    lastSeenAt: now,
    lastSeenBy: userId,
  };
  const [row] = await tx
    .insert(devices)
    .values({ orgId, id: input.deviceId, registeredBy: userId, ...values })
    .onConflictDoUpdate({ target: [devices.orgId, devices.id], set: values })
    .returning();
  return { device: row!, created: !existing };
}

export type DeviceCheck =
  | { status: "unregistered" }
  | { status: "revoked" }
  | { status: "ok"; name: string; branchId: string };

/** Is this device registered and allowed? Used before every push and pull. */
export async function checkDevice(tx: TenantTx, deviceId: string): Promise<DeviceCheck> {
  const [d] = await tx.select({ name: devices.name, branchId: devices.branchId, revokedAt: devices.revokedAt }).from(devices).where(eq(devices.id, deviceId)).limit(1);
  if (!d) return { status: "unregistered" };
  if (d.revokedAt) return { status: "revoked" };
  return { status: "ok", name: d.name, branchId: d.branchId };
}

/**
 * Record a check-in. `synced` marks a successful push or pull. Status is what the
 * device reports after the sync, so pending counts are as fresh as possible.
 * Does nothing for unregistered or revoked devices.
 */
export async function touchDevice(tx: TenantTx, deviceId: string, userId: string, opts: { synced: boolean; status?: DeviceStatus | null; now?: Date }) {
  const now = opts.now ?? new Date();
  const s = opts.status ? deviceStatus.parse(opts.status) : null;
  await tx
    .update(devices)
    .set({
      lastSeenAt: now,
      lastSeenBy: userId,
      ...(opts.synced ? { lastSyncAt: now } : {}),
      ...(s
        ? {
            pendingSales: s.pending,
            failedSales: s.failed,
            oldestPendingAt: s.pending > 0 && s.oldestPendingAt ? new Date(s.oldestPendingAt) : null,
            ...(s.installed !== undefined ? { installed: s.installed } : {}),
            ...(s.appVersion ? { appVersion: s.appVersion } : {}),
          }
        : {}),
    })
    .where(and(eq(devices.id, deviceId), sql`${devices.revokedAt} is null`));
}

/** Every device in the shop, newest check-in first, with branch and people names. */
export async function listDevices(tx: TenantTx): Promise<DeviceRow[]> {
  const registeredBy = sql<string | null>`(select u.name from "user" u where u.id = ${devices.registeredBy})`;
  const rows = await tx
    .select({
      id: devices.id,
      name: devices.name,
      branchId: devices.branchId,
      branchName: branches.name,
      platform: devices.platform,
      installed: devices.installed,
      appVersion: devices.appVersion,
      registeredAt: devices.registeredAt,
      registeredByName: registeredBy,
      lastSeenAt: devices.lastSeenAt,
      lastSeenByName: user.name,
      lastSyncAt: devices.lastSyncAt,
      pendingSales: devices.pendingSales,
      failedSales: devices.failedSales,
      oldestPendingAt: devices.oldestPendingAt,
      revokedAt: devices.revokedAt,
    })
    .from(devices)
    .leftJoin(branches, eq(branches.id, devices.branchId))
    .leftJoin(user, eq(user.id, devices.lastSeenBy))
    .orderBy(sql`${devices.revokedAt} is not null`, sql`${devices.lastSeenAt} desc nulls last`, asc(devices.name));
  return rows.map((r) => ({ ...r, registeredAt: new Date(r.registeredAt), lastSeenAt: r.lastSeenAt && new Date(r.lastSeenAt), lastSyncAt: r.lastSyncAt && new Date(r.lastSyncAt), oldestPendingAt: r.oldestPendingAt && new Date(r.oldestPendingAt), revokedAt: r.revokedAt && new Date(r.revokedAt) }));
}

export async function renameDevice(tx: TenantTx, deviceId: string, name: unknown) {
  const parsed = registerDeviceInput.shape.name.safeParse(name);
  if (!parsed.success) throw new DeviceError(parsed.error.issues[0]?.message ?? "Check the name");
  const r = await tx.update(devices).set({ name: parsed.data }).where(eq(devices.id, deviceId)).returning({ id: devices.id });
  if (r.length === 0) throw new DeviceError("No such device");
}

/** Stop a device syncing (lost or stolen), or allow it again. */
export async function setDeviceRevoked(tx: TenantTx, deviceId: string, revoked: boolean, userId: string) {
  const r = await tx
    .update(devices)
    .set(revoked ? { revokedAt: new Date(), revokedBy: userId } : { revokedAt: null, revokedBy: null })
    .where(eq(devices.id, deviceId))
    .returning({ id: devices.id, name: devices.name });
  if (r.length === 0) throw new DeviceError("No such device");
  return r[0]!;
}
