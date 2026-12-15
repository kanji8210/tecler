import type { Metadata } from "next";
import { Card } from "@/components/ui/card";
import { requirePermission } from "@/lib/session";
import { ImportForm } from "./import-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Import products" };

export default async function ImportProducts() {
  const shop = await requirePermission("inventory.edit");
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <header>
        <h1 className="font-display text-3xl font-bold">Import products</h1>
        <p className="text-sm text-muted">Bring in a whole shop's products from Excel or Google Sheets. Save the sheet as CSV, check it here, then import.</p>
      </header>
      <Card className="flex flex-col gap-3 text-sm">
        <h2 className="font-display text-lg font-semibold">How the sheet should look</h2>
        <p>One product per row, with a heading row. Only <b>name</b> and <b>price</b> are needed. The other columns are <b>barcode</b>, <b>cost</b>, <b>tax</b> (A exempt, B 16% VAT, C zero rated, D non-VAT, E 8%; blank means B), <b>unit</b>, <b>section</b>, <b>stock</b> (opening stock) and <b>reorder</b> (alert below).</p>
        <p>Format the barcode column as text in Excel, or long barcodes turn into numbers like 6.16E+12.</p>
        <p>A product whose barcode (or name, when it has no barcode) is already in TECLER is updated, not added again, and its stock is left as it is. So you can import the same sheet again to change prices.</p>
        <p><a className="font-semibold text-teal underline" href="/product-import-template.csv" download>Download a sample sheet</a></p>
      </Card>
      <Card><ImportForm branches={shop.branches} branchId={shop.branchId} /></Card>
    </div>
  );
}
