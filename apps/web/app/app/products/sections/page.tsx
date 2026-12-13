import Link from "next/link";
import { getDb, withTenant } from "@tecler/db";
import { STARTER_SECTIONS } from "@tecler/module-inventory";
import { listSections } from "@tecler/module-inventory/server";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { requirePermission } from "@/lib/session";
import { addStarterSectionsAction, setSectionActiveAction } from "./actions";
import { AddSectionForm, RenameSectionForm } from "./section-forms";

export const dynamic = "force-dynamic";

export default async function Sections() {
  const shop = await requirePermission("inventory.sections");
  const rows = await withTenant(getDb(), shop.orgId, (tx) => listSections(tx, { includeArchived: true }));
  const names = new Set(rows.map((r) => r.name.toLowerCase()));
  const missingStarters = STARTER_SECTIONS.filter((s) => !names.has(s.toLowerCase()));
  const active = rows.filter((r) => r.active);
  const archived = rows.filter((r) => !r.active);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-3xl font-bold">Sections</h1>
        <p className="text-sm text-muted">
          Group your products the way your shop is laid out, such as Fresh produce, Groceries or Household cleaning.
          Sales can then be filtered and compared by section. Put products in a section from the <Link href="/app/products" className="text-teal underline">Products</Link> page.
        </p>
      </header>

      <Card className="flex flex-col gap-4">
        <AddSectionForm />
        {missingStarters.length > 0 && (
          <form action={addStarterSectionsAction} className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
            <p className="flex-1 text-sm text-muted">Quick start: add {missingStarters.join(", ")}. You can rename or archive any of them later.</p>
            <Button type="submit" variant="outline" size="sm">Add common sections</Button>
          </form>
        )}
      </Card>

      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[520px] text-left text-sm">
          <thead className="border-b border-line text-muted">
            <tr><th className="p-3">Section</th><th className="p-3 text-right">Products</th><th className="p-3"><span className="sr-only">Actions</span></th></tr>
          </thead>
          <tbody>
            {active.length === 0 && <tr><td colSpan={3} className="p-6 text-center text-muted">No sections yet. Add your first one above.</td></tr>}
            {active.map((s) => (
              <tr key={s.id} className="border-b border-line last:border-0">
                <td className="p-3"><RenameSectionForm id={s.id} name={s.name} /></td>
                <td className="p-3 text-right">
                  <Link href={`/app/products?section=${s.id}`} className="text-teal underline">{s.products}</Link>
                </td>
                <td className="p-3 text-right">
                  <form action={setSectionActiveAction}>
                    <input type="hidden" name="id" value={s.id} />
                    <input type="hidden" name="active" value="false" />
                    <Button type="submit" variant="ghost" size="sm">Archive</Button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {archived.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-display text-lg font-semibold">Archived</h2>
          <p className="text-sm text-muted">Hidden from pickers. Their products and past sales keep the section, so old reports stay the same.</p>
          <Card className="p-0">
            <ul>
              {archived.map((s) => (
                <li key={s.id} className="flex items-center justify-between border-b border-line p-3 text-sm last:border-0">
                  <span>{s.name} <span className="text-muted">· {s.products} products</span></span>
                  <form action={setSectionActiveAction}>
                    <input type="hidden" name="id" value={s.id} />
                    <input type="hidden" name="active" value="true" />
                    <Button type="submit" variant="outline" size="sm">Restore</Button>
                  </form>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}
    </div>
  );
}
