import "server-only";
import { randomUUID } from "node:crypto";
import { Zip, ZipDeflate } from "fflate";
import { and, backups, desc, eq, getDb, lte, organization, sql, withTenant } from "@tecler/db";
import { audit } from "@tecler/module-settings/server";
import { backupSheets } from "./backup-tables";
import { backupsReady, deleteFile, saveFile } from "./backup-storage";
import { dateField } from "./billing";
import { cell } from "./csv";

export const KEEP_DAYS = 30;
const DAY = 24 * 3600 * 1000;
const PAGE = 2000;
/** A copy newer than this counts for tonight, so running the job twice or switching the plan off and on makes no extra copies. */
const RECENT = DAY / 2;

const heading = (c: string) => c.charAt(0).toUpperCase() + c.slice(1).replace(/_/g, " ");

const README = (shop: string, when: Date) => `TECLER backup of ${shop}
Made ${when.toLocaleString("en-KE", { timeZone: "Africa/Nairobi", dateStyle: "long", timeStyle: "short" })}, Nairobi time.

Each file is one list from your shop and opens in Excel or Google Sheets. Dates and times are Nairobi time.
The columns ending in "id" link the lists: a line in sale-lines.csv belongs to the sale with that id in sales.csv.
Passwords, till PINs and your M-Pesa, Pesapal and eTIMS keys are not in here.
Keep this file somewhere private. It holds your customers' and staff's details.
`;

/** Every record of one shop, as spreadsheets in a zip. All of them are read as they were at one moment. */
export async function buildBackup(orgId: string, shopName: string, now = new Date()): Promise<{ body: Buffer; rows: number }> {
  const chunks: Uint8Array[] = [];
  let failed: Error | null = null;
  const zip = new Zip((err, chunk) => { if (err) failed = err; else chunks.push(chunk); });
  const add = (name: string) => { const f = new ZipDeflate(name, { level: 6 }); f.mtime = now; zip.add(f); return f; };
  const bytes = (s: string) => new TextEncoder().encode(s);
  let total = 0;

  add("README.txt").push(bytes(README(shopName, now)), true);
  await withTenant(getDb(), orgId, async (tx) => {
    // Times come out as Nairobi text; a day of selling is easier to read that way.
    await tx.execute(sql`select set_config('TimeZone', 'Africa/Nairobi', true)`);
    for (const sheet of backupSheets()) {
      const file = add(`${sheet.file}.csv`);
      file.push(bytes(`\uFEFF${sheet.columns.map((c) => cell(heading(c))).join(",")}\r\n`));
      await tx.execute(sql.raw(`declare backup_rows no scroll cursor for ${sheet.query}`));
      for (;;) {
        const rows = (await tx.execute(sql.raw(`fetch ${PAGE} from backup_rows`))) as unknown as Record<string, unknown>[];
        if (rows.length) file.push(bytes(rows.map((r) => `${sheet.columns.map((c) => cell(r[c])).join(",")}\r\n`).join("")));
        total += rows.length;
        if (rows.length < PAGE) break;
      }
      await tx.execute(sql.raw("close backup_rows"));
      file.push(new Uint8Array(0), true);
    }
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
  zip.end();
  if (failed) throw failed;
  return { body: Buffer.concat(chunks), rows: total };
}

/** Saves one copy and records it, or records why it couldn't. Returns whether it worked. */
export async function backUpShop(orgId: string, shopName: string, now = new Date()): Promise<boolean> {
  const db = getDb();
  try {
    const { body, rows } = await buildBackup(orgId, shopName, now);
    const path = `backups/${orgId}/${dateField(now)}-${randomUUID()}.zip`;
    await saveFile(path, body, KEEP_DAYS);
    await withTenant(db, orgId, (tx) => tx.insert(backups).values({ orgId, path, bytes: body.length, rows, createdAt: now }));
    return true;
  } catch (e) {
    console.error("Backup failed", orgId, e);
    await withTenant(db, orgId, (tx) => tx.insert(backups).values({ orgId, error: (e instanceof Error ? e.message : "failed").slice(0, 300), createdAt: now }));
    return false;
  }
}

/** The copy made when a shop moves to the plan with backup, so it doesn't wait for the night. */
export async function firstBackup(orgId: string, shopName: string) {
  const last = await lastBackup(orgId);
  if (!last || Date.now() - last.createdAt.getTime() > RECENT) await backUpShop(orgId, shopName);
}

/** Deletes a shop's copies older than 30 days: the file first, so a row never disappears while its file stays. */
async function deleteOld(orgId: string, now: Date) {
  const db = getDb();
  const old = await withTenant(db, orgId, (tx) =>
    tx.select({ id: backups.id, path: backups.path }).from(backups).where(lte(backups.createdAt, new Date(now.getTime() - KEEP_DAYS * DAY))));
  for (const b of old) {
    if (b.path) await deleteFile(b.path);
    await withTenant(db, orgId, (tx) => tx.delete(backups).where(eq(backups.id, b.id)));
  }
  return old.length;
}

/** The nightly job. Shops whose last copy is oldest go first, so a night that runs out of time doesn't skip the same shop twice. */
export async function runNightlyBackups({ now = new Date(), budgetMs = 240_000 } = {}) {
  const started = Date.now();
  const shops = await getDb().select({ id: organization.id, name: organization.name, on: organization.backupPlan, paused: organization.suspendedAt }).from(organization);
  const result = { saved: 0, failed: 0, notReached: 0, deleted: 0 };
  const due: { id: string; name: string; last: number }[] = [];
  for (const s of shops) {
    try {
      result.deleted += await deleteOld(s.id, now);
    } catch (e) {
      console.error("Old backups not deleted", s.id, e);
    }
    if (!s.on || s.paused) continue;
    const last = (await lastBackup(s.id))?.createdAt.getTime() ?? 0;
    if (now.getTime() - last > RECENT) due.push({ id: s.id, name: s.name, last });
  }
  for (const s of due.sort((a, b) => a.last - b.last)) {
    if (Date.now() - started > budgetMs) result.notReached++;
    else if (await backUpShop(s.id, s.name)) result.saved++;
    else result.failed++;
  }
  return result;
}

const saved = sql`${backups.path} is not null`;

export async function lastBackup(orgId: string) {
  const [b] = await withTenant(getDb(), orgId, (tx) => tx.select({ createdAt: backups.createdAt }).from(backups).where(saved).orderBy(desc(backups.createdAt)).limit(1));
  return b ?? null;
}

export const listBackups = (orgId: string) =>
  withTenant(getDb(), orgId, (tx) =>
    tx.select({ id: backups.id, createdAt: backups.createdAt, bytes: backups.bytes, rows: backups.rows }).from(backups).where(saved).orderBy(desc(backups.createdAt)).limit(KEEP_DAYS + 10));

export async function findBackup(orgId: string, id: string) {
  const [b] = await withTenant(getDb(), orgId, (tx) => tx.select({ path: backups.path, createdAt: backups.createdAt }).from(backups).where(and(eq(backups.id, id), saved)).limit(1));
  return b ?? null;
}

/** Turns the plan with backup on or off. Returns what to tell the person when it can't. */
export async function setBackupPlan(orgId: string, on: boolean, userId: string | null): Promise<string | null> {
  if (on && !backupsReady()) return "Backup isn't available yet.";
  await getDb().update(organization).set({ backupPlan: on }).where(eq(organization.id, orgId));
  await withTenant(getDb(), orgId, (tx) => audit(tx, { orgId, userId, action: on ? "backup.switched_on" : "backup.switched_off", entity: "shop", entityId: orgId, data: null }));
  return null;
}
