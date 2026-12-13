"use server";
import { revalidatePath } from "next/cache";
import { getDb, withTenant } from "@tecler/db";
import { addStarterSections, createSection, renameSection, setSectionActive } from "@tecler/module-inventory/server";
import { audit } from "@tecler/module-settings/server";
import { requirePermission } from "@/lib/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface SectionState { error?: string; ok?: string }

const message = (e: unknown, fallback: string) =>
  e instanceof Error && "issues" in e ? "Enter a section name of up to 60 characters." : e instanceof Error && /already exists|doesn't exist/.test(e.message) ? e.message : fallback;

function done() {
  revalidatePath("/app/products/sections");
  revalidatePath("/app/products");
}

export async function addSectionAction(_: SectionState, form: FormData): Promise<SectionState> {
  const shop = await requirePermission("inventory.sections");
  try {
    await withTenant(getDb(), shop.orgId, async (tx) => {
      const s = await createSection(tx, shop.orgId, form.get("name"));
      await audit(tx, { orgId: shop.orgId, userId: shop.userId, action: "section.created", entity: "section", entityId: s.id, data: { name: s.name } });
    });
  } catch (e) {
    return { error: message(e, "Could not add the section.") };
  }
  done();
  return { ok: "Section added." };
}

export async function addStarterSectionsAction(): Promise<void> {
  const shop = await requirePermission("inventory.sections");
  await withTenant(getDb(), shop.orgId, async (tx) => {
    const added = await addStarterSections(tx, shop.orgId);
    if (added) await audit(tx, { orgId: shop.orgId, userId: shop.userId, action: "section.starters_added", entity: "section", entityId: null, data: { added } });
  });
  done();
}

export async function renameSectionAction(id: string, _: SectionState, form: FormData): Promise<SectionState> {
  const shop = await requirePermission("inventory.sections");
  if (!UUID.test(id)) return { error: "Section not found." };
  try {
    await withTenant(getDb(), shop.orgId, async (tx) => {
      await renameSection(tx, id, form.get("name"));
      await audit(tx, { orgId: shop.orgId, userId: shop.userId, action: "section.renamed", entity: "section", entityId: id, data: { name: String(form.get("name") ?? "") } });
    });
  } catch (e) {
    return { error: message(e, "Could not rename the section.") };
  }
  done();
  return { ok: "Saved." };
}

export async function setSectionActiveAction(form: FormData): Promise<void> {
  const shop = await requirePermission("inventory.sections");
  const id = String(form.get("id") ?? "");
  if (!UUID.test(id)) return;
  const active = form.get("active") === "true";
  await withTenant(getDb(), shop.orgId, async (tx) => {
    await setSectionActive(tx, id, active);
    await audit(tx, { orgId: shop.orgId, userId: shop.userId, action: active ? "section.restored" : "section.archived", entity: "section", entityId: id, data: null });
  });
  done();
}
