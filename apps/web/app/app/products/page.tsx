import Link from "next/link";
import { Card } from "@/components/ui/card";
import { cn, kes } from "@/lib/utils";
import { can, requireShop } from "@/lib/session";
import { getDb, withTenant } from "@tecler/db";
import { listProducts, listSections, stockLevels } from "@tecler/module-inventory/server";
import { MoveToSection } from "./move-section";
import { ProductForm } from "./product-form";

export const dynamic = "force-dynamic";

export default async function Products({ searchParams }: { searchParams: Promise<{ section?: string }> }) {
  const shop = await requireShop();
  const { section } = await searchParams;
  const { rows, levels, sections } = await withTenant(getDb(), shop.orgId, async (tx) => ({
    rows: await listProducts(tx),
    levels: await stockLevels(tx, shop.branchId),
    sections: await listSections(tx, { includeArchived: true }),
  }));
  const canEdit = can(shop, "inventory.edit");
  const canManageSections = can(shop, "inventory.sections");
  const nameOf = new Map(sections.map((s) => [s.id, s.name]));
  const pickable = sections.filter((s) => s.active).map((s) => ({ id: s.id, name: s.name }));
  const shown = section === "none" ? rows.filter((p) => !p.sectionId) : section && nameOf.has(section) ? rows.filter((p) => p.sectionId === section) : rows;
  const unsorted = rows.filter((p) => !p.sectionId).length;

  const chip = (href: string, label: string, on: boolean) => (
    <Link key={href} href={href} aria-current={on ? "true" : undefined}
      className={cn("rounded-full border px-3 py-1 text-sm", on ? "border-teal bg-teal text-white" : "border-line bg-white text-ink hover:bg-mist")}>
      {label}
    </Link>
  );

  const table = (
    <table className="w-full min-w-[720px] text-left text-sm">
      <thead className="border-b border-line text-muted">
        <tr>
          {canEdit && <th className="w-10 p-3"><span className="sr-only">Select</span></th>}
          <th className="p-3">Name</th><th className="p-3">Section</th><th className="p-3">Barcode</th><th className="p-3">Tax</th>
          <th className="p-3 text-right">Price</th><th className="p-3 text-right">In stock</th>
        </tr>
      </thead>
      <tbody>
        {shown.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-muted">{rows.length ? "No products in this section." : "No products yet. Add your first one above."}</td></tr>}
        {shown.map((p) => (
          <tr key={p.id} className="border-b border-line last:border-0">
            {canEdit && (
              <td className="p-3">
                <input type="checkbox" name="ids" value={p.id} aria-label={`Select ${p.name}`} className="size-4 accent-teal" />
              </td>
            )}
            <td className="p-3 font-medium">{p.name}</td>
            <td className="p-3">{p.sectionId ? nameOf.get(p.sectionId) : <span className="text-muted">—</span>}</td>
            <td className="p-3 text-muted">{p.barcode ?? "—"}</td>
            <td className="p-3">{p.taxType}</td>
            <td className="p-3 text-right">{kes(Number(p.unitPrice))}</td>
            <td className="p-3 text-right">{levels.get(p.id) ?? 0} {p.unit}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl font-bold">Products</h1>
        {canManageSections && <Link href="/app/products/sections" className="text-sm text-teal underline">Manage sections</Link>}
      </div>
      {canEdit && <Card><ProductForm sections={pickable} /></Card>}

      {sections.length > 0 ? (
        <nav aria-label="Filter by section" className="flex flex-wrap gap-2">
          {chip("/app/products", `All (${rows.length})`, !section)}
          {sections.filter((s) => s.active || s.products > 0).map((s) => chip(`/app/products?section=${s.id}`, `${s.name} (${s.products})`, section === s.id))}
          {unsorted > 0 && chip("/app/products?section=none", `No section (${unsorted})`, section === "none")}
        </nav>
      ) : canManageSections ? (
        <p className="text-sm text-muted">
          Tip: <Link href="/app/products/sections" className="text-teal underline">set up sections</Link> such as Fresh produce or Groceries to see sales by section.
        </p>
      ) : null}

      <Card className="overflow-x-auto p-0">
        {canEdit && pickable.length > 0 ? <MoveToSection sections={pickable}>{table}</MoveToSection> : table}
      </Card>
    </div>
  );
}
