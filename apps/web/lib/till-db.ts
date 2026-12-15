"use client";
import Dexie, { type Table } from "dexie";
import type { TaxType } from "@tecler/core";

export interface CachedProduct {
  id: string;
  name: string;
  barcode: string | null;
  itemCode: string;
  classCode: string;
  taxType: TaxType;
  unit: string;
  unitPrice: number;
  onHand: number;
}

export type TenderMethod = "cash" | "mpesa" | "card" | "credit";

/** One part of a sale's payment. A sale can be split across several. */
export interface TenderPayment {
  method: TenderMethod;
  /** The part of the sale this payment covers (cash excludes the change). */
  amount: number;
  providerRef?: string;
  /** M-Pesa prompt or Pesapal payment this came from. */
  requestId?: string;
  change?: number;
}

/** Prompt-style payments the shop has switched on. */
export interface PaymentOptions { mpesaPrompt: boolean; pesapal: boolean; cardTerminal: boolean }

export async function getPaymentOptions(): Promise<PaymentOptions> {
  try {
    return { mpesaPrompt: false, pesapal: false, cardTerminal: false, ...JSON.parse((await getMeta("payments")) ?? "{}") };
  } catch {
    return { mpesaPrompt: false, pesapal: false, cardTerminal: false };
  }
}

export interface QueuedSale {
  id: string;
  branchId: string;
  soldAt: string;
  buyerPin?: string | null;
  lines: {
    productId?: string | null;
    itemCode: string;
    classCode: string;
    name: string;
    unitPrice: number;
    quantity: number;
    taxType: TaxType;
  }[];
  payments: TenderPayment[];
  total: number;
  /** 0 = waiting to sync, 1 = synced, 2 = rejected by server. Dexie indexes numbers, not booleans. */
  synced: 0 | 1 | 2;
  demo?: boolean;
  error?: string;
  /** Who served, for the receipt. */
  cashier?: string;
}

/** Printed on till receipts. Cached with the catalogue so receipts print offline. */
export interface ReceiptHead {
  name: string;
  legalName: string | null;
  kraPin: string | null;
  vatRegistered: boolean;
  address: string | null;
  phone: string | null;
  email: string | null;
  receiptFooter: string | null;
  branch?: string;
}

/** How this device prints. Kept on the device, since each till has its own printer. */
export interface PrintSettings {
  /** Roll width in millimetres: 58mm (small mobile and Bluetooth printers) or 80mm (counter printers). */
  paper: 58 | 80;
  /** Open the print dialog straight after each sale. */
  autoPrint: boolean;
}

export async function getPrintSettings(): Promise<PrintSettings> {
  try {
    return { paper: 80, autoPrint: false, ...JSON.parse((await getMeta("print")) ?? "{}") };
  } catch {
    return { paper: 80, autoPrint: false };
  }
}

export async function getReceiptHead(): Promise<ReceiptHead | null> {
  try {
    return JSON.parse((await getMeta("receipt")) ?? "null");
  } catch {
    return null;
  }
}

export interface Meta {
  key: string;
  value: string;
}

/** On-device database. The till sells from this, with or without internet. */
class TillDB extends Dexie {
  products!: Table<CachedProduct, string>;
  sales!: Table<QueuedSale, string>;
  meta!: Table<Meta, string>;
  constructor() {
    super("tecler-till");
    this.version(1).stores({
      products: "id, barcode, name",
      sales: "id, synced, soldAt",
      meta: "key",
    });
  }
}

export const tillDb = new TillDB();

export const DEMO_PRODUCTS: CachedProduct[] = [
  { id: "demo-sugar", name: "Sugar 2kg", barcode: "6161100000017", itemCode: "", classCode: "", taxType: "B", unit: "pc", unitPrice: 349, onHand: 20 },
  { id: "demo-milk", name: "Fresh milk 500ml", barcode: "6161100000024", itemCode: "", classCode: "", taxType: "A", unit: "pc", unitPrice: 65, onHand: 40 },
  { id: "demo-bread", name: "White bread 400g", barcode: "6161100000031", itemCode: "", classCode: "", taxType: "C", unit: "pc", unitPrice: 70, onHand: 30 },
  { id: "demo-soap", name: "Bar soap 800g", barcode: "6161100000048", itemCode: "", classCode: "", taxType: "B", unit: "pc", unitPrice: 230, onHand: 15 },
  { id: "demo-flour", name: "Maize flour 2kg", barcode: "6161100000055", itemCode: "", classCode: "", taxType: "A", unit: "pc", unitPrice: 189, onHand: 25 },
  { id: "demo-soda", name: "Soda 500ml", barcode: "6161100000062", itemCode: "", classCode: "", taxType: "B", unit: "pc", unitPrice: 70, onHand: 48 },
];

export async function getMeta(key: string) {
  return (await tillDb.meta.get(key))?.value;
}

export async function setMeta(key: string, value: string) {
  await tillDb.meta.put({ key, value });
}

export async function deviceId(): Promise<string> {
  let id = await getMeta("deviceId");
  if (!id) {
    id = crypto.randomUUID();
    await setMeta("deviceId", id);
  }
  return id;
}

/** Download the shop's catalogue when online. Returns false when signed out (demo mode). */
export async function refreshCatalog(): Promise<"ok" | "signed_out" | "offline"> {
  if (!navigator.onLine) return "offline";
  try {
    const res = await fetch("/api/sync/catalog", { cache: "no-store" });
    if (res.status === 401 || res.status === 403 || res.status === 503) return "signed_out";
    if (!res.ok) return "offline";
    const data = (await res.json()) as { branchId: string; products: CachedProduct[]; cashier: string; shopName?: string; payments?: PaymentOptions; receipt?: ReceiptHead; role?: string };
    await tillDb.transaction("rw", tillDb.products, tillDb.meta, async () => {
      await tillDb.products.clear();
      await tillDb.products.bulkPut(data.products);
      await setMeta("branchId", data.branchId);
      await setMeta("cashier", data.cashier);
      await setMeta("role", data.role ?? "");
      await setMeta("payments", JSON.stringify(data.payments ?? {}));
      await setMeta("receipt", JSON.stringify(data.receipt ?? { name: data.shopName ?? "My shop" }));
      await setMeta("mode", "live");
    });
    return "ok";
  } catch {
    return "offline";
  }
}

/** Push queued sales. Safe to call often: the server ignores sales it already has. */
export async function flushSales(): Promise<number> {
  if (!navigator.onLine) return 0;
  const pending = (await tillDb.sales.where("synced").equals(0).toArray()).filter((s) => !s.demo);
  if (pending.length === 0) return 0;
  try {
    const res = await fetch("/api/sync/push", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        deviceId: await deviceId(),
        sales: pending.map(({ synced: _s, total: _t, demo: _d, error: _e, cashier: _c, ...sale }) => sale),
      }),
    });
    if (!res.ok) return 0;
    const { results } = (await res.json()) as { results: { id: string; status: string; error?: string }[] };
    for (const r of results) {
      if (r.status === "created" || r.status === "duplicate") await tillDb.sales.update(r.id, { synced: 1 });
      else await tillDb.sales.update(r.id, { synced: 2, error: r.error });
    }
    return results.length;
  } catch {
    return 0;
  }
}
