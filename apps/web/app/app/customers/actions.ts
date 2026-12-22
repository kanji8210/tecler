"use server";
import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import { dbFault, getDb, isConnectionFault, withTenant } from "@tecler/db";
import { audit } from "@tecler/module-settings/server";
import {
  CrmError, applyCustomerPaymentOnAccount, createCustomer, createCustomerInvoice, isDuplicatePhone, recordCustomerPayment, voidCustomerPayment,
} from "@tecler/module-crm/server";
import type { ActionState } from "@/components/form-kit";
import { serverFault } from "@/lib/server-fault";
import { readLines } from "@/lib/options";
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
        paymentTermsDays: Number(form.get("paymentTermsDays") || 30),
      }, shop.userId, can(shop, "crm.credit")),
    );
    revalidatePath("/app/customers");
    return { ok: `${c.name} registered.` };
  } catch (e) {
    if (e instanceof ZodError) return { error: `Customer not registered. ${[...new Set(e.issues.map((i) => i.message))].join(" ")}` };
    if (e instanceof CrmError) return { error: `Customer not registered. ${e.message}` };
    if (isDuplicatePhone(e)) return { error: "Customer not registered. That phone number is already registered to another customer." };
    if (isConnectionFault(dbFault(e))) return { error: "TECLER couldn't reach its database. Nothing is wrong with what you typed. Wait a minute and check the customer list before you try again." };
    return { error: serverFault(e, "addCustomer") };
  }
}

function problem(e: unknown, fallback: string): ActionState {
  if (e instanceof ZodError) return { error: e.issues[0]!.message };
  if (e instanceof CrmError) return { error: e.message };
  console.error(e);
  return { error: fallback };
}

const touched = () => {
  revalidatePath("/app/customers");
  revalidatePath("/app/customers/invoices");
  revalidatePath("/app/customers/payments");
  revalidatePath("/app/customers/receivables");
};

export async function addInvoiceAction(_: ActionState, form: FormData): Promise<ActionState> {
  const shop = await requirePermission("crm.invoice");
  try {
    const inv = await withTenant(getDb(), shop.orgId, async (tx) => {
      const row = await createCustomerInvoice(tx, shop.orgId, {
        branchId: String(form.get("branchId") || shop.branchId),
        customerId: String(form.get("customerId") ?? ""),
        dueDate: (form.get("dueDate") as string) || null,
        lines: readLines(form) as never,
      }, shop.userId);
      await audit(tx, { orgId: shop.orgId, userId: shop.userId, action: "customer_invoice.issued", entity: "sale", entityId: row.id, data: { customer: row.customerName, total: row.total, dueDate: row.dueDate } });
      return row;
    });
    touched();
    revalidatePath("/app/sales");
    revalidatePath("/app/stock");
    return { ok: `Invoice for ${inv.customerName} saved, due ${inv.dueDate}. It gets its KRA eTIMS number once it is signed.` };
  } catch (e) {
    return problem(e, "Could not save the invoice.");
  }
}

export async function addCustomerPaymentAction(_: ActionState, form: FormData): Promise<ActionState> {
  const shop = await requirePermission("crm.invoice");
  const amount = Number(form.get("amount") || 0);
  const saleId = (form.get("saleId") as string) || null;
  try {
    const p = await withTenant(getDb(), shop.orgId, async (tx) => {
      const row = await recordCustomerPayment(tx, shop.orgId, {
        customerId: String(form.get("customerId") ?? ""),
        receivedOn: String(form.get("receivedOn") ?? ""),
        method: String(form.get("method")) as never,
        reference: form.get("reference") as string,
        amount,
        allocations: saleId ? [{ saleId, amount }] : [],
        note: form.get("note") as string,
      }, shop.userId);
      await audit(tx, { orgId: shop.orgId, userId: shop.userId, action: "customer_payment.received", entity: "customer_payment", entityId: row.id, data: { number: row.number, amount: row.amount, method: row.method } });
      return row;
    });
    touched();
    const left = p.onAccount > 0 ? ` KES ${p.onAccount.toLocaleString("en-KE")} is held on account for the next invoice.` : "";
    return { ok: `${p.number} saved for ${p.customerName}.${left}` };
  } catch (e) {
    return problem(e, "Could not save the payment.");
  }
}

export async function applyCustomerOnAccountAction(_: ActionState, form: FormData): Promise<ActionState> {
  const shop = await requirePermission("crm.invoice");
  const id = String(form.get("id"));
  try {
    await withTenant(getDb(), shop.orgId, async (tx) => {
      const r = await applyCustomerPaymentOnAccount(tx, shop.orgId, id);
      await audit(tx, { orgId: shop.orgId, userId: shop.userId, action: "customer_payment.applied", entity: "customer_payment", entityId: id, data: r });
    });
  } catch (e) {
    return problem(e, "Could not apply the payment.");
  }
  touched();
  return { ok: "Applied." };
}

export async function voidCustomerPaymentAction(_: ActionState, form: FormData): Promise<ActionState> {
  const shop = await requirePermission("crm.invoice");
  const id = String(form.get("id"));
  try {
    await withTenant(getDb(), shop.orgId, async (tx) => {
      const p = await voidCustomerPayment(tx, id);
      await audit(tx, { orgId: shop.orgId, userId: shop.userId, action: "customer_payment.voided", entity: "customer_payment", entityId: id, data: { number: p.number } });
    });
  } catch (e) {
    return problem(e, "Could not void the payment.");
  }
  touched();
  return { ok: "Voided." };
}
