import "server-only";
import { createReadStream } from "node:fs";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { del, get, put } from "@vercel/blob";

/**
 * Where the copies live, away from the main database: a private Vercel Blob store when one is
 * connected to the project, or a folder (BACKUP_DIR) on your own server.
 */
const dir = () => process.env.BACKUP_DIR || null;
const blob = () => Boolean(process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN);

/** False until storage is set up. The plan with backup isn't sold before that. */
export const backupsReady = () => Boolean(dir()) || blob();

/** The store retries for minutes by itself. Stop sooner, so one bad night for one shop doesn't use up everyone's. */
const giveUp = () => AbortSignal.timeout(60_000);

const local = (p: string) => path.join(/* turbopackIgnore: true */ dir()!, p);

export async function saveFile(p: string, body: Buffer, keepDays: number) {
  if (dir()) {
    await mkdir(path.dirname(local(p)), { recursive: true, mode: 0o700 });
    // Written under another name first, so a crash never leaves half a copy that looks whole.
    await writeFile(`${local(p)}.part`, body, { mode: 0o600 });
    await rename(`${local(p)}.part`, local(p));
    return;
  }
  // The store deletes it too, in case the shop itself is deleted and nobody else does.
  await put(p, body, { access: "private", addRandomSuffix: false, contentType: "application/zip", ttlDays: keepDays + 1, abortSignal: giveUp() });
}

export async function readFile(p: string): Promise<ReadableStream<Uint8Array> | null> {
  if (dir()) {
    const stream = createReadStream(local(p));
    const opened = await new Promise<boolean>((ok) => { stream.once("open", () => ok(true)); stream.once("error", () => ok(false)); });
    return opened ? (Readable.toWeb(stream) as ReadableStream<Uint8Array>) : null;
  }
  const r = await get(p, { access: "private" });
  return r?.statusCode === 200 ? r.stream : null;
}

export async function deleteFile(p: string) {
  if (dir()) await rm(local(p), { force: true });
  else await del(p, { abortSignal: giveUp() });
}
