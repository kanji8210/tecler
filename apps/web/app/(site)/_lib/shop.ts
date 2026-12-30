import { suggestReorder } from "@tecler/module-analytics/metrics";

/**
 * The demo shop behind the homepage. Every scene reads and changes this one shop, so what
 * is scanned in the first scene is what gets paid for in the second, and cutting the
 * internet in the third is felt everywhere.
 */
export type ProductId = "unga" | "milk" | "sugar";

export const PRODUCTS: Record<ProductId, { name: string; price: number }> = {
  unga: { name: "Unga 2kg", price: 230 },
  milk: { name: "Milk 500ml", price: 65 },
  sugar: { name: "Sugar 2kg", price: 349 },
};

export interface Sale {
  id: number;
  amount: number;
  /** Packets of unga in this sale: the product the ordering scene follows. */
  unga: number;
  synced: boolean;
}

export interface Shop {
  basket: Partial<Record<ProductId, number>>;
  online: boolean;
  /** Sales made on this page. The day's earlier sales are in OPENING. */
  sales: Sale[];
  /** Packets of unga the shop sells a day, set on the ordering scene. */
  pace: number;
}

/** Sales the demo shop had already made today, before the visitor arrived. */
export const OPENING = { count: 41, total: 18_460 };
/** How many sales can wait at once: what fits on the drawing. A real till has no such limit. */
export const MAX_WAITING = 6;

/** What one of the shop's cashiers had sold of that. */
export const CASHIER_OPENING = { count: 14, total: 6_235 };

/** Unga sold on each of the last ten days, oldest first, and what is on the shelf this morning. */
export const PAST_DAYS = [7, 9, 6, 8, 10, 9, 5, 8, 7, 9];
const ON_SHELF = 70;
/** How far daily sales usually stray from the pace, how long the supplier takes, and how long one order should last. */
const SPREAD = 2.5;
export const LEAD_DAYS = 3;
export const COVER_DAYS = 7;

export const START: Shop = { basket: {}, online: true, sales: [], pace: 8 };

export type Action =
  | { type: "scan"; id: ProductId }
  | { type: "sell"; amount: number; unga: number; emptyBasket?: boolean }
  | { type: "pace"; pace: number }
  | { type: "connect"; online: boolean }
  | { type: "syncOne" };

export const waiting = (s: Shop) => s.sales.filter((x) => !x.synced);

export function shopReducer(s: Shop, a: Action): Shop {
  switch (a.type) {
    case "scan":
      return { ...s, basket: { ...s.basket, [a.id]: Math.min(99, (s.basket[a.id] ?? 0) + 1) } };
    case "sell": {
      const sale = { id: (s.sales.at(-1)?.id ?? 0) + 1, amount: a.amount, unga: a.unga, synced: s.online && waiting(s).length === 0 };
      return { ...s, sales: [...s.sales, sale], basket: a.emptyBasket ? {} : s.basket };
    }
    case "pace":
      return { ...s, pace: a.pace };
    case "connect":
      return { ...s, online: a.online };
    case "syncOne": {
      const next = waiting(s)[0];
      if (!s.online || !next) return s;
      return { ...s, sales: s.sales.map((x) => (x === next ? { ...x, synced: true } : x)) };
    }
  }
}

export const basketTotal = (b: Shop["basket"]) =>
  (Object.keys(b) as ProductId[]).reduce((sum, id) => sum + PRODUCTS[id].price * (b[id] ?? 0), 0);

/** What the till knows, and what has reached the owner. They differ only while sales wait. */
export function dayTotals(s: Shop) {
  const add = (sales: Sale[]) => ({
    count: OPENING.count + sales.length,
    total: OPENING.total + sales.reduce((sum, x) => sum + x.amount, 0),
  });
  return { till: add(s.sales), owner: add(s.sales.filter((x) => x.synced)) };
}

/** Unga on the shelf as the owner sees it: a waiting sale hasn't been counted yet. */
export const shelf = (s: Shop) => Math.max(0, s.sales.reduce((left, x) => (x.synced ? left - x.unga : left), ON_SHELF));

/** When to order unga and how much, by the same rule the app uses. */
export function plan(s: Shop) {
  const rule = { minQty: null, maxQty: null, leadTimeDays: LEAD_DAYS, coverDays: COVER_DAYS };
  const left = shelf(s);
  const now = suggestReorder(left, s.pace, SPREAD, rule);
  const inDays = now.orderInDays ?? 0;
  // What will be left on the day the order goes in, and so how much it takes to fill up again.
  const thenLeft = Math.max(0, left - inDays * s.pace);
  return { left, min: now.min, max: now.max, inDays, quantity: Math.max(0, Math.ceil(now.max - thenLeft)) };
}

export const orderWhen = (days: number) => (days <= 0 ? "Order today" : days === 1 ? "Order tomorrow" : `Order in ${days} days`);

export const kes = (n: number) => `Ksh ${n.toLocaleString("en-KE")}`;
