import { db } from "./db";

const API = import.meta.env.VITE_API_URL ?? "http://localhost:4000";

/** Push unsynced sales when online. Safe to call repeatedly: the server is idempotent by sale id. */
export async function flushOutbox(deviceId: string): Promise<number> {
  if (!navigator.onLine) return 0;
  const pending = await db.sales.where("synced").equals(0).toArray();
  if (pending.length === 0) return 0;
  const res = await fetch(`${API}/sync/push`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ deviceId, sales: pending.map(({ id, createdAt, lines }) => ({ id, createdAt, lines })) }),
  });
  if (!res.ok) return 0;
  await db.sales.where("id").anyOf(pending.map((s) => s.id)).modify({ synced: 1 });
  return pending.length;
}
