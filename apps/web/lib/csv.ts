/** One CSV cell: quoted, with anything a spreadsheet would run as a formula turned into plain text. Numbers stay numbers. */
export function cell(v: unknown): string {
  const s = v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
  const formula = /^[=+\-@\t\r]/.test(s) && !/^-\d+(\.\d+)?$/.test(s);
  return `"${(formula ? `'${s}` : s).replace(/"/g, '""')}"`;
}
