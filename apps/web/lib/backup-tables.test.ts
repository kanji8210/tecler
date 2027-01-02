import { describe, expect, it } from "vitest";
import { backupSheets } from "./backup-tables";
import { cell } from "./csv";

describe("backup sheets", () => {
  const sheets = backupSheets();
  it("covers what a shop would need", () => {
    const files = sheets.map((s) => s.file);
    for (const f of ["shop", "branches", "products", "stock-movements", "stock-on-hand", "sales", "sale-lines", "payments", "customers", "customer-payments", "suppliers", "supplier-bills", "purchase-orders", "goods-receipts", "shifts", "delivery-notes", "delivery-note-lines", "staff", "audit-log"]) expect(files).toContain(f);
    expect(new Set(files).size).toBe(files.length);
  });
  it("never copies keys, PINs or passwords", () => {
    for (const s of sheets) expect(`${s.file}: ${s.columns.join(" ")} ${s.query}`).not.toMatch(/secret|hash|token|password|integrations/i);
  });
});

describe("csv cells", () => {
  it("defuses formulas but leaves numbers alone", () => {
    expect(cell("=1+1")).toBe(`"'=1+1"`);
    expect(cell("-2+3")).toBe(`"'-2+3"`);
    expect(cell("-250.00")).toBe('"-250.00"');
    expect(cell('5" pipe')).toBe('"5"" pipe"');
    expect(cell({ a: 1 })).toBe('"{""a"":1}"');
    expect(cell(null)).toBe('""');
  });
});
