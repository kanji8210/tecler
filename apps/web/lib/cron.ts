import "server-only";
import { timingSafeEqual } from "node:crypto";

/** Whether a request comes from the scheduler, which sends CRON_SECRET as a bearer token. */
export function authorised(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}
