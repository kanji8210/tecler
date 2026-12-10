/**
 * KRA eTIMS tax types. Codes match the eTIMS code list (taxTyCd).
 * A, C and D all compute zero tax but are reported in different VAT return boxes.
 */
export const TAX_TYPES = {
  A: { label: "Exempt", rate: 0 },
  B: { label: "Standard VAT", rate: 16 },
  C: { label: "Zero rated", rate: 0 },
  D: { label: "Non-VAT", rate: 0 },
  E: { label: "Reduced rate (8%)", rate: 8 },
} as const;

export type TaxType = keyof typeof TAX_TYPES;

/** Round half up to 2 decimal places, working in integer cents to avoid float drift. */
export function round2(value: number): number {
  const sign = value < 0 ? -1 : 1;
  return (sign * Math.round(Math.abs(value) * 100 + Number.EPSILON)) / 100;
}

/**
 * Split a VAT-inclusive amount into taxable amount and tax.
 * Kenyan shelf prices are VAT-inclusive, so this is the normal direction.
 */
export function splitInclusive(totalInclusive: number, taxType: TaxType) {
  const rate = TAX_TYPES[taxType].rate;
  const taxable = round2(totalInclusive / (1 + rate / 100));
  const tax = round2(totalInclusive - taxable);
  return { taxable, tax, total: round2(totalInclusive) };
}
