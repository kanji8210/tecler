import { round2, splitInclusive, TAX_TYPES, type TaxType } from "./tax";

export interface SaleLine {
  itemCode: string;        // KRA item code (itemCd)
  classCode: string;       // KRA item classification code (itemClsCd)
  name: string;
  barcode?: string;
  unitPrice: number;       // VAT-inclusive, KES
  quantity: number;
  discount?: number;       // KES off the line, VAT-inclusive
  taxType: TaxType;
}

export interface LineTotals {
  taxable: number;
  tax: number;
  total: number;
}

export type TaxBuckets = Record<TaxType, { taxable: number; tax: number; rate: number }>;

export interface SaleTotals {
  lines: LineTotals[];
  buckets: TaxBuckets;
  totalTaxable: number;
  totalTax: number;
  total: number;
}

/**
 * Compute line and header totals the way eTIMS validates them:
 * each line is rounded first, then lines are summed, so line sums always tie to the header.
 */
export function computeSaleTotals(lines: SaleLine[]): SaleTotals {
  const buckets = Object.fromEntries(
    (Object.keys(TAX_TYPES) as TaxType[]).map((t) => [t, { taxable: 0, tax: 0, rate: TAX_TYPES[t].rate }]),
  ) as TaxBuckets;

  const lineTotals = lines.map((line) => {
    const gross = round2(line.unitPrice * line.quantity - (line.discount ?? 0));
    const split = splitInclusive(gross, line.taxType);
    const bucket = buckets[line.taxType];
    bucket.taxable = round2(bucket.taxable + split.taxable);
    bucket.tax = round2(bucket.tax + split.tax);
    return split;
  });

  const totalTaxable = round2(lineTotals.reduce((s, l) => s + l.taxable, 0));
  const totalTax = round2(lineTotals.reduce((s, l) => s + l.tax, 0));
  const total = round2(lineTotals.reduce((s, l) => s + l.total, 0));
  return { lines: lineTotals, buckets, totalTaxable, totalTax, total };
}
