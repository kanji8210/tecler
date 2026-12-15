"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError } from "zod";
import { getDb, withTenant } from "@tecler/db";
import { audit } from "@tecler/module-settings/server";
import {
  ProcurementError, applyPaymentOnAccount, createPurchaseOrder, createSupplier, createSupplierBill, createSupplierReturn, receiveGoods,
  recordSupplierPayment, setPurchaseOrderStatus, settleSupplierReturn, voidSupplierBill, voidSupplierPayment,
} from "@tecler/module-procurement/server";
import type { ActionState } from "@/components/form-kit";
import { readLines } from "@/lib/options";
import { requirePermission } from "@/lib/session";

function problem(e: unknown, fallback: string): ActionState {
  if (e instanceof ZodError) return { error: e.issues[0]!.message };
  if (e instanceof ProcurementError) return { error: e.message };
  if (e instanceof Error && /bills_supplier_invoice_uq/.test(e.message)) return { error: "That supplier invoice is already entered." };
  if (e instanceof Error && /_uq/.test(e.message)) return { error: "That name is already registered." };
  console.error(e);
  return { error: fallback };
}

const branchOf = (form: FormData, fallback: string) => String(form.get("branchId") || fallback);

export async function addSupplierAction(_: ActionState, form: FormData): Promise<ActionState> {
  const shop = await requirePermission("procurement.suppliers");
  try {
    const s = await withTenant(getDb(), shop.orgId, async (tx) => {
      const row = await createSupplier(tx, shop.orgId, {
        name: String(form.get("name") ?? ""),
        contactName: form.get("contactName") as string,
        phone: form.get("phone") as string,
        email: form.get("email") as string,
        kraPin: form.get("kraPin") as string,
        address: form.get("address") as string,
        paymentTermsDays: Number(form.get("paymentTermsDays") || 0),
      }, shop.userId);
      await audit(tx, { orgId: shop.orgId, userId: shop.userId, action: "supplier.registered", entity: "supplier", entityId: row.id, data: { name: row.name } });
      return row;
    });
    revalidatePath("/app/procurement/suppliers");
    return { ok: `${s.name} registered.` };
  } catch (e) {
    return problem(e, "Could not register the supplier.");
  }
}

export async function createOrderAction(_: ActionState, form: FormData): Promise<ActionState> {
  const shop = await requirePermission("procurement.order");
  let id = "";
  try {
    const po = await withTenant(getDb(), shop.orgId, (tx) =>
      createPurchaseOrder(tx, shop.orgId, {
        branchId: branchOf(form, shop.branchId),
        supplierId: String(form.get("supplierId") ?? ""),
        expectedAt: (form.get("expectedAt") as string) || null,
        note: form.get("note") as string,
        lines: readLines(form) as never,
      }, shop.userId),
    );
    id = po.id;
  } catch (e) {
    return problem(e, "Could not save the purchase order.");
  }
  revalidatePath("/app/procurement/orders");
  redirect(`/app/procurement/orders/${id}`);
}

export async function orderStatusAction(_: ActionState, form: FormData): Promise<ActionState> {
  const shop = await requirePermission("procurement.order");
  const id = String(form.get("id"));
  const status = form.get("status") === "cancelled" ? "cancelled" : "sent";
  try {
    await withTenant(getDb(), shop.orgId, async (tx) => {
      await setPurchaseOrderStatus(tx, id, status);
      await audit(tx, { orgId: shop.orgId, userId: shop.userId, action: `purchase_order.${status}`, entity: "purchase_order", entityId: id });
    });
  } catch (e) {
    return problem(e, "Could not update the order.");
  }
  revalidatePath(`/app/procurement/orders/${id}`);
  return { ok: "Updated." };
}

export async function receiveGoodsAction(_: ActionState, form: FormData): Promise<ActionState> {
  const shop = await requirePermission("procurement.receive");
  try {
    const grn = await withTenant(getDb(), shop.orgId, (tx) =>
      receiveGoods(tx, shop.orgId, {
        branchId: branchOf(form, shop.branchId),
        supplierId: String(form.get("supplierId") ?? ""),
        poId: (form.get("poId") as string) || null,
        supplierInvoiceNo: form.get("supplierInvoiceNo") as string,
        deliveryNoteNo: form.get("deliveryNoteNo") as string,
        note: form.get("note") as string,
        updateCostPrices: form.get("updateCostPrices") === "on",
        lines: readLines(form) as never,
      }, shop.userId),
    );
    revalidatePath("/app/procurement/receipts");
    revalidatePath("/app/stock");
    return { ok: `${grn.number} booked into stock.` };
  } catch (e) {
    return problem(e, "Could not book the delivery.");
  }
}

export async function supplierReturnAction(_: ActionState, form: FormData): Promise<ActionState> {
  const shop = await requirePermission("procurement.return");
  try {
    const r = await withTenant(getDb(), shop.orgId, (tx) =>
      createSupplierReturn(tx, shop.orgId, {
        branchId: branchOf(form, shop.branchId),
        supplierId: String(form.get("supplierId") ?? ""),
        reason: String(form.get("reason")) as never,
        note: form.get("note") as string,
        lines: readLines(form) as never,
      }, shop.userId),
    );
    revalidatePath("/app/procurement/returns");
    revalidatePath("/app/stock");
    return { ok: `${r.number} saved. Print the return note and send it with the goods.` };
  } catch (e) {
    return problem(e, "Could not save the return.");
  }
}

export async function settleReturnAction(_: ActionState, form: FormData): Promise<ActionState> {
  const shop = await requirePermission("procurement.suppliers");
  const id = String(form.get("id"));
  try {
    await withTenant(getDb(), shop.orgId, async (tx) => {
      const r = await settleSupplierReturn(tx, id, form.get("outcome") === "replaced" ? "replaced" : "credited", (form.get("ref") as string) || null);
      await audit(tx, { orgId: shop.orgId, userId: shop.userId, action: `supplier_return.${r.status}`, entity: "supplier_return", entityId: id, data: { ref: r.supplierCreditRef } });
    });
  } catch (e) {
    return problem(e, "Could not close the return.");
  }
  revalidatePath("/app/procurement/returns");
  return { ok: "Closed." };
}

const optionalNumber = (v: FormDataEntryValue | null) => (v === null || String(v).trim() === "" ? null : Number(v));

export async function addBillAction(_: ActionState, form: FormData): Promise<ActionState> {
  const shop = await requirePermission("procurement.bills");
  try {
    const bill = await withTenant(getDb(), shop.orgId, async (tx) => {
      const b = await createSupplierBill(tx, shop.orgId, {
        branchId: branchOf(form, shop.branchId),
        supplierId: String(form.get("supplierId") ?? ""),
        supplierInvoiceNo: String(form.get("supplierInvoiceNo") ?? ""),
        invoiceDate: String(form.get("invoiceDate") ?? ""),
        dueDate: (form.get("dueDate") as string) || null,
        total: Number(form.get("total") || 0),
        vatAmount: optionalNumber(form.get("vatAmount")),
        receiptIds: form.getAll("receiptIds").map(String),
        note: form.get("note") as string,
      }, shop.userId);
      await audit(tx, { orgId: shop.orgId, userId: shop.userId, action: "supplier_bill.entered", entity: "supplier_bill", entityId: b.id, data: { number: b.number, total: b.total, variance: b.variance } });
      return b;
    });
    revalidatePath("/app/procurement/bills");
    revalidatePath("/app/procurement/payables");
    const off = bill.variance ? ` It is ${bill.variance > 0 ? "more" : "less"} than the deliveries by KES ${Math.abs(bill.variance).toLocaleString("en-KE")}, so check it with the supplier.` : "";
    return { ok: `${bill.number} saved, due ${bill.dueDate}.${off}` };
  } catch (e) {
    return problem(e, "Could not save the bill.");
  }
}

export async function voidBillAction(_: ActionState, form: FormData): Promise<ActionState> {
  const shop = await requirePermission("procurement.bills");
  const id = String(form.get("id"));
  try {
    await withTenant(getDb(), shop.orgId, async (tx) => {
      const b = await voidSupplierBill(tx, id);
      await audit(tx, { orgId: shop.orgId, userId: shop.userId, action: "supplier_bill.voided", entity: "supplier_bill", entityId: id, data: { number: b.number } });
    });
  } catch (e) {
    return problem(e, "Could not void the bill.");
  }
  revalidatePath("/app/procurement/bills");
  revalidatePath("/app/procurement/payables");
  return { ok: "Voided." };
}

export async function addPaymentAction(_: ActionState, form: FormData): Promise<ActionState> {
  const shop = await requirePermission("procurement.bills");
  const amount = Number(form.get("amount") || 0);
  const billId = (form.get("billId") as string) || null;
  try {
    const p = await withTenant(getDb(), shop.orgId, async (tx) => {
      const row = await recordSupplierPayment(tx, shop.orgId, {
        supplierId: String(form.get("supplierId") ?? ""),
        paidOn: String(form.get("paidOn") ?? ""),
        method: String(form.get("method")) as never,
        reference: form.get("reference") as string,
        amount,
        allocations: billId ? [{ billId, amount }] : [],
        note: form.get("note") as string,
      }, shop.userId);
      await audit(tx, { orgId: shop.orgId, userId: shop.userId, action: "supplier_payment.recorded", entity: "supplier_payment", entityId: row.id, data: { number: row.number, amount: row.amount, method: row.method } });
      return row;
    });
    revalidatePath("/app/procurement/payments");
    revalidatePath("/app/procurement/bills");
    revalidatePath("/app/procurement/payables");
    const left = p.onAccount > 0 ? ` KES ${p.onAccount.toLocaleString("en-KE")} is held on account for the next bill.` : "";
    return { ok: `${p.number} saved.${left}` };
  } catch (e) {
    return problem(e, "Could not save the payment.");
  }
}

export async function applyOnAccountAction(_: ActionState, form: FormData): Promise<ActionState> {
  const shop = await requirePermission("procurement.bills");
  const id = String(form.get("id"));
  try {
    await withTenant(getDb(), shop.orgId, async (tx) => {
      const r = await applyPaymentOnAccount(tx, shop.orgId, id);
      await audit(tx, { orgId: shop.orgId, userId: shop.userId, action: "supplier_payment.applied", entity: "supplier_payment", entityId: id, data: r });
    });
  } catch (e) {
    return problem(e, "Could not apply the payment.");
  }
  revalidatePath("/app/procurement/payments");
  revalidatePath("/app/procurement/bills");
  revalidatePath("/app/procurement/payables");
  return { ok: "Applied." };
}

export async function voidPaymentAction(_: ActionState, form: FormData): Promise<ActionState> {
  const shop = await requirePermission("procurement.bills");
  const id = String(form.get("id"));
  try {
    await withTenant(getDb(), shop.orgId, async (tx) => {
      const p = await voidSupplierPayment(tx, id);
      await audit(tx, { orgId: shop.orgId, userId: shop.userId, action: "supplier_payment.voided", entity: "supplier_payment", entityId: id, data: { number: p.number } });
    });
  } catch (e) {
    return problem(e, "Could not void the payment.");
  }
  revalidatePath("/app/procurement/payments");
  revalidatePath("/app/procurement/bills");
  revalidatePath("/app/procurement/payables");
  return { ok: "Voided." };
}
