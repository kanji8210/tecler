import Dexie, { type Table } from "dexie";
import type { SaleLine } from "@tecler/core";

export interface Product extends Omit<SaleLine, "quantity" | "discount"> {
  id: string;
  stock: number;
}

export interface LocalSale {
  id: string;
  createdAt: string;
  lines: SaleLine[];
  total: number;
  synced: 0 | 1; // Dexie indexes numbers, not booleans
}

/** On-device database: the till works fully offline from this. */
class TeclerDB extends Dexie {
  products!: Table<Product, string>;
  sales!: Table<LocalSale, string>;
  constructor() {
    super("tecler");
    this.version(1).stores({
      products: "id, barcode, name",
      sales: "id, createdAt, synced",
    });
  }
}

export const db = new TeclerDB();
