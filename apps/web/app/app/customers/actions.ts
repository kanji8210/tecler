"use server";
import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import { getDb, withTenant } from "@tecler/db";
import { createCustomer } from "@tecler/module-crm/server";
import type { ActionState } from "@/components/form-kit";
import { can, requirePermission } from "@/lib/session";

export async function addCustomerAction(_: ActionState, form: FormData): Promise<ActionState> {
  const shop = await requirePermission("crm.edit");
  try {
    const c = await withTenant(getDb(), shop.orgId, (tx) =>
      createCustomer(tx, shop.orgId, {
        name: String(form.get("name") ?? ""),
        phone: form.get("phone") as string,
        email: form.get("email") as string,
        kraPin: form.get("kraPin") as string,
        address: form.get("address") as string,
        creditLimit: form.get("creditLimit") ? Number(form.get("creditLimit")) : null,
      }, shop.userId, can(shop, "crm.credit")),
    );
    revalidatePath("/app/customers");
    return { ok: `${c.name} registered.` };
  } catch (e) {
    if (e instanceof ZodError) return { error: e.issues[0]!.message };
    if (e instanceof Error && e.message.includes("customers_org_phone_uq")) return { error: "A customer with that phone is already registered." };
    console.error(e);
    return { error: "Could not register the customer." };
  }
}
