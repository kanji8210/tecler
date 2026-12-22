/**
 * Bring a shop's products in from a spreadsheet saved as CSV: names, barcodes, prices,
 * tax types, sections and opening stock. Existing products (same barcode, or same name when
 * there is no barcode) get their prices and details updated instead of being added twice.
 */
import { and, eq, isNull, products, sections, sql, type TenantTx } from "@tecler/db";
import type { TaxType } from "@tecler/core";
import { MAX_PRICE, MAX_QUANTITY } from "./index";
import { recordMovement } from "./server";

export const IMPORT_MAX_ROWS = 5000;

export interface ImportRow {
  line: number;
  name: string;
  barcode: string | null;
  unitPrice: number;
  costPrice: number | null;
  taxType: TaxType;
  unit: string;
  section: string | null;
  openingStock: number;
  reorderLevel: number | null;
}

export interface ImportPlan {
  rows: ImportRow[];
  errors: { line: number; message: string }[];
  /** Columns that were recognised, for the preview. */
  columns: string[];
}

type Field = "name" | "barcode" | "price" | "cost" | "tax" | "unit" | "section" | "stock" | "reorder";

const ALIASES: Record<Field, string[]> = {
  name: ["name", "product", "product name", "item", "item name", "description"],
  barcode: ["barcode", "bar code", "ean", "upc", "code", "sku"],
  price: ["price", "selling price", "unit price", "retail price", "sale price", "sp"],
  cost: ["cost", "cost price", "buying price", "purchase price", "bp"],
  tax: ["tax", "tax type", "vat", "tax code"],
  unit: ["unit", "uom", "unit of measure"],
  section: ["section", "category", "department", "group"],
  stock: ["stock", "qty", "quantity", "opening stock", "on hand", "stock on hand"],
  reorder: ["reorder", "reorder level", "min", "minimum", "alert below"],
};

/** Split CSV text into rows. Handles quoted fields, doubled quotes and commas, semicolons or tabs. */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^﻿/, "");
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? "";
  const counts = [",", ";", "\t"].map((d) => [d, firstLine.split(d).length] as const);
  const delim = counts.sort((a, b) => b[1] - a[1])[0]![0];
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i]!;
    if (quoted) {
      if (c === '"' && clean[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field === "") quoted = true;
    else if (c === delim) { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && clean[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((v) => v.trim() !== "")) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((v) => v.trim() !== "")) rows.push(row);
  return rows;
}

const num = (v: string | undefined): number | null => {
  if (v == null) return null;
  const t = v.replace(/kes|ksh|sh\.?/gi, "").replace(/[,\s]/g, "").trim();
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};

/** Reads A to E, or words and rates people use: "16%", "VAT", "exempt", "zero", "8". */
export function parseTaxType(v: string | undefined): TaxType | null {
  const t = (v ?? "").trim().toLowerCase().replace("%", "");
  if (t === "") return "B";
  if (/^[a-e]$/.test(t)) return t.toUpperCase() as TaxType;
  if (t === "16" || t === "vat" || t === "standard" || t === "vatable") return "B";
  if (t === "8" || t === "reduced") return "E";
  if (t.startsWith("exempt")) return "A";
  if (t.startsWith("zero") || t === "0") return "C";
  if (t.startsWith("non")) return "D";
  return null;
}

/** Check every row and say what would happen, without touching the database. */
export function planImport(text: string): ImportPlan {
  const all = parseCsv(text);
  const errors: ImportPlan["errors"] = [];
  if (all.length < 2) return { rows: [], errors: [{ line: 1, message: "The file needs a heading row and at least one product." }], columns: [] };
  const header = all[0]!.map((h) => h.trim().toLowerCase());
  const col = {} as Record<Field, number>;
  for (const f of Object.keys(ALIASES) as Field[]) col[f] = header.findIndex((h) => ALIASES[f].includes(h));
  if (col.name < 0) errors.push({ line: 1, message: "No product name column. Name one column \"name\"." });
  if (col.price < 0) errors.push({ line: 1, message: "No selling price column. Name one column \"price\"." });
  if (errors.length) return { rows: [], errors, columns: [] };
  if (all.length - 1 > IMPORT_MAX_ROWS) return { rows: [], errors: [{ line: 1, message: `Import up to ${IMPORT_MAX_ROWS} products at a time.` }], columns: [] };

  const rows: ImportRow[] = [];
  const seenBarcodes = new Map<string, number>();
  all.slice(1).forEach((r, i) => {
    const line = i + 2;
    const get = (f: Field) => (col[f] >= 0 ? r[col[f]]?.trim() : undefined);
    const name = get("name") ?? "";
    const problems: string[] = [];
    if (!name) problems.push("no name");
    if (name.length > 200) problems.push("name longer than 200 characters");
    const price = num(get("price"));
    if (price == null || Number.isNaN(price) || price < 0) problems.push("selling price missing or not a number");
    else if (price > MAX_PRICE) problems.push("selling price is too big");
    const cost = num(get("cost"));
    if (cost != null && (Number.isNaN(cost) || cost < 0)) problems.push("cost price is not a number");
    else if (cost != null && cost > MAX_PRICE) problems.push("cost price is too big");
    const stock = num(get("stock"));
    if (stock != null && (Number.isNaN(stock) || stock < 0)) problems.push("stock is not a number");
    else if (stock != null && stock > MAX_QUANTITY) problems.push("stock is too big");
    const reorder = num(get("reorder"));
    if (reorder != null && (Number.isNaN(reorder) || reorder < 0)) problems.push("reorder level is not a number");
    else if (reorder != null && reorder > MAX_QUANTITY) problems.push("reorder level is too big");
    const taxType = parseTaxType(get("tax"));
    if (!taxType) problems.push(`tax type "${get("tax")}" not recognised (use A to E, 16%, 8%, exempt or zero)`);
    let barcode = get("barcode") || null;
    // Spreadsheets turn long barcodes into 6.1611E+12; those can't be recovered.
    if (barcode && /e\+/i.test(barcode)) problems.push("barcode was turned into a number by the spreadsheet (format the column as text)");
    if (barcode) barcode = barcode.replace(/\s/g, "");
    if (barcode && barcode.length > 64) problems.push("barcode longer than 64 characters");
    if (barcode && seenBarcodes.has(barcode)) problems.push(`same barcode as line ${seenBarcodes.get(barcode)}`);
    if (barcode) seenBarcodes.set(barcode, line);
    if (problems.length) {
      errors.push({ line, message: `${name || "Row"}: ${problems.join("; ")}` });
      return;
    }
    rows.push({
      line,
      name,
      barcode,
      unitPrice: price!,
      costPrice: cost,
      taxType: taxType!,
      unit: (get("unit") || "pc").slice(0, 20),
      section: get("section") || null,
      openingStock: stock ?? 0,
      reorderLevel: reorder,
    });
  });
  return { rows, errors, columns: (Object.keys(col) as Field[]).filter((f) => col[f] >= 0) };
}

export interface ImportResult { created: number; updated: number; sectionsCreated: number; stockAdded: number }

/**
 * Write a checked plan. New products get their opening stock in the given branch. Products
 * that already exist get name, prices, tax type, unit, section and reorder level updated; their
 * stock is left alone (count it with a stock adjustment instead), so importing twice is safe.
 */
export async function importProducts(tx: TenantTx, orgId: string, branchId: string, rows: ImportRow[], userId?: string): Promise<ImportResult> {
  const result: ImportResult = { created: 0, updated: 0, sectionsCreated: 0, stockAdded: 0 };
  const sectionIds = new Map((await tx.select({ id: sections.id, name: sections.name }).from(sections)).map((s) => [s.name.toLowerCase(), s.id]));

  async function sectionId(name: string | null): Promise<string | null> {
    if (!name) return null;
    const key = name.trim().toLowerCase();
    const found = sectionIds.get(key);
    if (found) return found;
    const [row] = await tx.insert(sections).values({ orgId, name: name.trim().slice(0, 60) }).returning({ id: sections.id });
    sectionIds.set(key, row!.id);
    result.sectionsCreated++;
    return row!.id;
  }

  for (const r of rows) {
    const [existing] = r.barcode
      ? await tx.select({ id: products.id }).from(products).where(eq(products.barcode, r.barcode)).limit(1)
      : await tx.select({ id: products.id }).from(products).where(and(isNull(products.barcode), sql`lower(${products.name}) = ${r.name.toLowerCase()}`)).limit(1);
    const values = {
      name: r.name,
      taxType: r.taxType,
      unit: r.unit,
      unitPrice: r.unitPrice.toFixed(2),
      ...(r.costPrice != null ? { costPrice: r.costPrice.toFixed(2) } : {}),
      ...(r.reorderLevel != null ? { reorderLevel: String(r.reorderLevel) } : {}),
      ...(r.section ? { sectionId: await sectionId(r.section) } : {}),
    };
    if (existing) {
      await tx.update(products).set(values).where(eq(products.id, existing.id));
      result.updated++;
      continue;
    }
    const [p] = await tx.insert(products).values({ orgId, barcode: r.barcode, ...values }).returning({ id: products.id });
    result.created++;
    if (r.openingStock > 0) {
      await recordMovement(tx, { orgId, branchId, productId: p!.id, kind: "opening", quantity: r.openingStock, referenceType: "import", createdBy: userId });
      result.stockAdded++;
    }
  }
  return result;
}
