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
  synced: boolean;
}

export interface Shop {
  basket: Partial<Record<ProductId, number>>;
  online: boolean;
  /** Sales made on this page. The day's earlier sales are in OPENING. */
  sales: Sale[];
}

/** Sales the demo shop had already made today, before the visitor arrived. */
export const OPENING = { count: 41, total: 18_460 };
/** How many sales can wait at once: what fits on the drawing. A real till has no such limit. */
export const MAX_WAITING = 6;

export const START: Shop = { basket: {}, online: true, sales: [] };

export type Action =
  | { type: "scan"; id: ProductId }
  | { type: "sell"; amount: number; emptyBasket?: boolean }
  | { type: "connect"; online: boolean }
  | { type: "syncOne" };

export const waiting = (s: Shop) => s.sales.filter((x) => !x.synced);

export function shopReducer(s: Shop, a: Action): Shop {
  switch (a.type) {
    case "scan":
      return { ...s, basket: { ...s.basket, [a.id]: Math.min(99, (s.basket[a.id] ?? 0) + 1) } };
    case "sell": {
      const sale = { id: (s.sales.at(-1)?.id ?? 0) + 1, amount: a.amount, synced: s.online && waiting(s).length === 0 };
      return { ...s, sales: [...s.sales, sale], basket: a.emptyBasket ? {} : s.basket };
    }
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

export const kes = (n: number) => `Ksh ${n.toLocaleString("en-KE")}`;
