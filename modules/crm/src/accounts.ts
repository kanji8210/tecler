/**
 * Customer accounts: invoices on credit (sales with an amount on the customer's account),
 * payments received against them, ageing and statements.
 */
import { randomUUID } from "node:crypto";
import { computeSaleTotals, round2 } from "@tecler/core";
import {
  allocateDocNo, and, asc, customerPaymentAllocations, customerPayments, customers, desc, eq, events, gte, inArray, products, sales, sql,
  type TenantTx,
} from "@tecler/db";
import { recordSale } from "@tecler/module-pos/server";
import { customerInvoiceInput, customerPaymentInput, type CustomerInvoiceInput, type CustomerPaymentInput } from "./index";

export class CrmError extends Error {}

/** Today's date in Kenya, as YYYY-MM-DD. */
export const kenyaToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Nairobi" }).format(new Date());

const addDays = (iso: string, days: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/** The number printed on the invoice: the eTIMS number once signed, a short id before. */
export const invoiceNumberSql = sql<string>`case when ${sales.etimsInvoiceNo} is not null then 'INV-' || lpad(${sales.etimsInvoiceNo}::text, 6, '0') else 'S-' || upper(left(${sales.id}::text, 8)) end`;

/** Device id stored on invoices raised in the back office rather than at a till. */
export const BACK_OFFICE_DEVICE = "back-office";

/** Open invoices less unallocated payments, for one customer id expression. */
const owedSql = (customerId: ReturnType<typeof sql>) => sql`
  coalesce((select sum(s.on_account - s.paid_on_account) from pos.sales s where s.customer_id = ${customerId} and s.status = 'completed'), 0)
  - coalesce((select sum(p.amount - coalesce((select sum(a.amount) from core.customer_payment_allocations a where a.payment_id = p.id), 0))
      from core.customer_payments p where p.customer_id = ${customerId} and p.status = 'posted'), 0)`;

export async function customerBalance(tx: TenantTx, customerId: string) {
  const [row] = await tx.select({ owed: sql<string>`(${owedSql(sql`${customerId}::uuid`)})` }).from(sql`(select 1) x`);
  return round2(Number(row!.owed));
}

async function getCustomer(tx: TenantTx, id: string) {
  const [c] = await tx.select().from(customers).where(eq(customers.id, id)).limit(1);
  return c ?? null;
}

/**
 * Raise an invoice on credit from the back office. It is recorded as a sale (so stock goes
 * down and it is signed with KRA eTIMS like any other sale) with the whole total on the
 * customer's account, due after the customer's payment terms.
 */
export async function createCustomerInvoice(tx: TenantTx, orgId: string, raw: CustomerInvoiceInput, createdBy?: string, today = kenyaToday()) {
  const inv = customerInvoiceInput.parse(raw);
  const customer = await getCustomer(tx, inv.customerId);
  if (!customer || !customer.active) throw new CrmError("Customer not found");

  const ids = [...new Set(inv.lines.map((l) => l.productId))];
  const prods = new Map((await tx.select().from(products).where(inArray(products.id, ids))).map((p) => [p.id, p]));
  const lines = inv.lines.map((l) => {
    const p = prods.get(l.productId);
    if (!p) throw new CrmError("One of the products was not found");
    return {
      productId: p.id,
      itemCode: p.itemCode ?? "",
      classCode: p.classCode ?? "",
      name: p.name,
      unitPrice: l.unitPrice ?? Number(p.unitPrice),
      quantity: l.quantity,
      discount: l.discount ?? 0,
      taxType: p.taxType as "A" | "B" | "C" | "D" | "E",
    };
  });
  const total = computeSaleTotals(lines).total;
  if (total <= 0) throw new CrmError("The invoice total must be more than zero");

  if (customer.creditLimit != null) {
    const owed = await customerBalance(tx, customer.id);
    const limit = Number(customer.creditLimit);
    if (owed + total > limit + 0.005) {
      throw new CrmError(`${customer.name} owes KES ${owed.toFixed(2)} and their credit limit is KES ${limit.toFixed(2)}, so this invoice of KES ${total.toFixed(2)} goes over it`);
    }
  }

  const dueDate = inv.dueDate ?? addDays(today, customer.paymentTermsDays);
  if (dueDate < today) throw new CrmError("The due date is in the past");

  const id = randomUUID();
  await recordSale(
    tx,
    orgId,
    BACK_OFFICE_DEVICE,
    {
      id,
      branchId: inv.branchId,
      soldAt: new Date().toISOString(),
      buyerPin: customer.kraPin,
      buyerName: customer.name,
      lines,
      payments: [{ method: "credit", amount: total }],
    },
    createdBy,
  );
  const [sale] = await tx
    .update(sales)
    .set({ customerId: customer.id, dueDate, onAccount: total.toFixed(2) })
    .where(eq(sales.id, id))
    .returning({ id: sales.id, total: sales.total, dueDate: sales.dueDate, number: invoiceNumberSql });
  await tx.insert(events).values({ orgId, type: "customer.invoice", payload: { saleId: id, customerId: customer.id, total, dueDate } });
  return { ...sale!, customerName: customer.name };
}

export async function listCustomerInvoices(tx: TenantTx, opts: { customerId?: string; openOnly?: boolean; limit?: number } = {}) {
  return tx
    .select({
      id: sales.id,
      number: invoiceNumberSql,
      customerId: sales.customerId,
      customerName: customers.name,
      soldAt: sales.soldAt,
      dueDate: sales.dueDate,
      total: sales.total,
      onAccount: sales.onAccount,
      paidOnAccount: sales.paidOnAccount,
      /** The part of paidOnAccount that came off through credit notes rather than money. */
      credited: sql<string>`coalesce((select sum(c.on_account) from pos.sales c where c.original_sale_id = "pos"."sales"."id" and c.status = 'credit_note'), 0)`,
      etimsStatus: sales.etimsStatus,
    })
    .from(sales)
    .innerJoin(customers, eq(customers.id, sales.customerId))
    .where(
      and(
        eq(sales.status, "completed"),
        gte(sales.onAccount, "0.01"),
        opts.customerId ? eq(sales.customerId, opts.customerId) : undefined,
        opts.openOnly ? sql`${sales.paidOnAccount} < ${sales.onAccount}` : undefined,
      ),
    )
    .orderBy(opts.openOnly ? asc(sales.dueDate) : desc(sales.soldAt))
    .limit(opts.limit ?? 200);
}

/** Spread `available` over the customer's open invoices: the ones asked for, or oldest due first. */
async function allocate(
  tx: TenantTx,
  orgId: string,
  customerId: string,
  paymentId: string,
  available: number,
  requested: { saleId: string; amount: number }[],
) {
  const open = await tx
    .select({ id: sales.id, onAccount: sales.onAccount, paid: sales.paidOnAccount })
    .from(sales)
    .where(and(eq(sales.customerId, customerId), eq(sales.status, "completed"), sql`${sales.paidOnAccount} < ${sales.onAccount}`))
    .orderBy(asc(sales.dueDate), asc(sales.soldAt))
    .for("update");
  const outstanding = new Map(open.map((s) => [s.id, round2(Number(s.onAccount) - Number(s.paid))]));

  let plan: { saleId: string; amount: number }[];
  if (requested.length) {
    if (new Set(requested.map((r) => r.saleId)).size !== requested.length) throw new CrmError("An invoice is listed twice");
    for (const r of requested) {
      const left = outstanding.get(r.saleId);
      if (left === undefined) throw new CrmError("One of the invoices is not open for this customer");
      if (r.amount > left) throw new CrmError(`That is more than the ${left.toFixed(2)} still owed on the invoice`);
    }
    if (round2(requested.reduce((s, r) => s + r.amount, 0)) > available) throw new CrmError("The amounts on the invoices add up to more than the payment");
    plan = requested;
  } else {
    plan = [];
    let left = available;
    for (const s of open) {
      if (left <= 0) break;
      const take = round2(Math.min(left, outstanding.get(s.id)!));
      if (take > 0) plan.push({ saleId: s.id, amount: take });
      left = round2(left - take);
    }
  }

  if (plan.length) {
    await tx.insert(customerPaymentAllocations).values(plan.map((a) => ({ orgId, paymentId, saleId: a.saleId, amount: a.amount.toFixed(2) })));
    for (const a of plan) {
      await tx.update(sales).set({ paidOnAccount: sql`${sales.paidOnAccount} + ${a.amount.toFixed(2)}::numeric` }).where(eq(sales.id, a.saleId));
    }
  }
  return round2(plan.reduce((s, a) => s + a.amount, 0));
}

/** Record money received from a customer and settle invoices with it. What is left stays on account. */
export async function recordCustomerPayment(tx: TenantTx, orgId: string, raw: CustomerPaymentInput, createdBy?: string) {
  const p = customerPaymentInput.parse(raw);
  const customer = await getCustomer(tx, p.customerId);
  if (!customer) throw new CrmError("Customer not found");
  if (p.method !== "cash" && !p.reference) throw new CrmError("Enter the M-Pesa code, bank reference, cheque or card approval number");

  const number = await allocateDocNo(tx, orgId, "customer_payment");
  const [payment] = await tx
    .insert(customerPayments)
    .values({
      orgId,
      customerId: p.customerId,
      number,
      receivedOn: p.receivedOn,
      method: p.method,
      reference: p.reference ? p.reference.toUpperCase() : null,
      amount: p.amount.toFixed(2),
      note: p.note,
      createdBy: createdBy ?? null,
    })
    .returning();
  const allocated = await allocate(tx, orgId, p.customerId, payment!.id, p.amount, p.allocations);
  await tx.insert(events).values({ orgId, type: "customer.payment", payload: { paymentId: payment!.id, number, customerId: p.customerId, amount: p.amount, method: p.method } });
  return { ...payment!, customerName: customer.name, allocated, onAccount: round2(p.amount - allocated) };
}

/** Use what is left of an earlier payment to settle open invoices, oldest first. */
export async function applyCustomerPaymentOnAccount(tx: TenantTx, orgId: string, paymentId: string) {
  const [payment] = await tx.select().from(customerPayments).where(eq(customerPayments.id, paymentId)).for("update").limit(1);
  if (!payment || payment.status !== "posted") throw new CrmError("Payment not found or void");
  const [used] = await tx
    .select({ total: sql<string>`coalesce(sum(${customerPaymentAllocations.amount}), 0)` })
    .from(customerPaymentAllocations)
    .where(eq(customerPaymentAllocations.paymentId, paymentId));
  const left = round2(Number(payment.amount) - Number(used!.total));
  if (left <= 0) throw new CrmError("Nothing is left on this payment");
  const allocated = await allocate(tx, orgId, payment.customerId, paymentId, left, []);
  return { allocated, onAccount: round2(left - allocated) };
}

/** Void a payment entered by mistake. The invoices it settled are owed again. */
export async function voidCustomerPayment(tx: TenantTx, id: string) {
  const [payment] = await tx.select().from(customerPayments).where(eq(customerPayments.id, id)).for("update").limit(1);
  if (!payment || payment.status !== "posted") throw new CrmError("Payment not found or already void");
  const allocs = await tx.select().from(customerPaymentAllocations).where(eq(customerPaymentAllocations.paymentId, id));
  for (const a of allocs) {
    await tx.update(sales).set({ paidOnAccount: sql`${sales.paidOnAccount} - ${a.amount}::numeric` }).where(eq(sales.id, a.saleId));
  }
  await tx.delete(customerPaymentAllocations).where(eq(customerPaymentAllocations.paymentId, id));
  const [row] = await tx.update(customerPayments).set({ status: "void" }).where(eq(customerPayments.id, id)).returning();
  return row!;
}

export async function listCustomerPayments(tx: TenantTx, opts: { customerId?: string; limit?: number } = {}) {
  return tx
    .select({
      id: customerPayments.id,
      number: customerPayments.number,
      customerId: customerPayments.customerId,
      customerName: customers.name,
      receivedOn: customerPayments.receivedOn,
      method: customerPayments.method,
      reference: customerPayments.reference,
      amount: customerPayments.amount,
      status: customerPayments.status,
      allocated: sql<string>`coalesce((select sum(a.amount) from core.customer_payment_allocations a where a.payment_id = ${customerPayments.id}), 0)`,
      invoices: sql<string | null>`(select string_agg(case when s.etims_invoice_no is not null then 'INV-' || lpad(s.etims_invoice_no::text, 6, '0') else 'S-' || upper(left(s.id::text, 8)) end, ', ')
        from core.customer_payment_allocations a join pos.sales s on s.id = a.sale_id where a.payment_id = ${customerPayments.id})`,
    })
    .from(customerPayments)
    .innerJoin(customers, eq(customers.id, customerPayments.customerId))
    .where(opts.customerId ? eq(customerPayments.customerId, opts.customerId) : undefined)
    .orderBy(desc(customerPayments.receivedOn), desc(customerPayments.createdAt))
    .limit(opts.limit ?? 200);
}

export async function getCustomerPayment(tx: TenantTx, id: string) {
  const [payment] = await tx.select().from(customerPayments).where(eq(customerPayments.id, id)).limit(1);
  if (!payment) return null;
  const customer = await getCustomer(tx, payment.customerId);
  const invoices = await tx
    .select({ id: sales.id, number: invoiceNumberSql, soldAt: sales.soldAt, total: sales.total, amount: customerPaymentAllocations.amount })
    .from(customerPaymentAllocations)
    .innerJoin(sales, eq(sales.id, customerPaymentAllocations.saleId))
    .where(eq(customerPaymentAllocations.paymentId, id))
    .orderBy(sales.soldAt);
  return { payment, customer: customer!, invoices };
}

export interface CustomerAgeing {
  customerId: string;
  customerName: string;
  phone: string | null;
  creditLimit: number | null;
  notDue: number;
  days1to30: number;
  days31to60: number;
  days61to90: number;
  over90: number;
  /** Payments not yet matched to an invoice. Shown as a negative. */
  credits: number;
  balance: number;
}

/** What each customer owes as of a date, split by how far past the due date each invoice is. */
export async function receivablesAgeing(tx: TenantTx, asOf: string = kenyaToday()): Promise<CustomerAgeing[]> {
  const bucket = (cond: ReturnType<typeof sql>) =>
    sql<string>`coalesce((select sum(s.on_account - s.paid_on_account) from pos.sales s
      where s.customer_id = "customers"."id" and s.status = 'completed' and s.paid_on_account < s.on_account and ${cond}), 0)`;
  const age = sql`(${asOf}::date - s.due_date)`;
  const rows = await tx
    .select({
      customerId: customers.id,
      customerName: customers.name,
      phone: customers.phone,
      creditLimit: customers.creditLimit,
      notDue: bucket(sql`(s.due_date is null or ${age} <= 0)`),
      days1to30: bucket(sql`${age} between 1 and 30`),
      days31to60: bucket(sql`${age} between 31 and 60`),
      days61to90: bucket(sql`${age} between 61 and 90`),
      over90: bucket(sql`${age} > 90`),
      owed: sql<string>`(${owedSql(sql`"customers"."id"`)})`,
    })
    .from(customers)
    .orderBy(customers.name);
  return rows
    .map((r) => {
      const buckets = [r.notDue, r.days1to30, r.days31to60, r.days61to90, r.over90].map(Number);
      const balance = round2(Number(r.owed));
      return {
        customerId: r.customerId,
        customerName: r.customerName,
        phone: r.phone,
        creditLimit: r.creditLimit == null ? null : Number(r.creditLimit),
        notDue: buckets[0]!,
        days1to30: buckets[1]!,
        days31to60: buckets[2]!,
        days61to90: buckets[3]!,
        over90: buckets[4]!,
        credits: round2(balance - buckets.reduce((s, n) => s + n, 0)),
        balance,
      };
    })
    .filter((r) => r.balance !== 0 || r.credits !== 0);
}

export interface CustomerStatementEntry {
  date: string;
  kind: "invoice" | "payment" | "credit";
  id: string;
  number: string;
  detail: string;
  /** Positive adds to what the customer owes, negative reduces it. */
  amount: number;
  balance: number;
}

/** A customer's account: invoices, credit notes and payments in date order with a running balance. */
export async function customerStatement(tx: TenantTx, customerId: string, opts: { from?: string; to?: string } = {}) {
  const customer = await getCustomer(tx, customerId);
  if (!customer) throw new CrmError("Customer not found");
  const to = opts.to ?? kenyaToday();
  const from = opts.from ?? addDays(to, -90);

  const invoices = await tx
    .select({
      id: sales.id,
      date: sql<string>`to_char(${sales.soldAt} at time zone 'Africa/Nairobi', 'YYYY-MM-DD')`,
      number: invoiceNumberSql,
      dueDate: sales.dueDate,
      amount: sales.onAccount,
      at: sales.soldAt,
    })
    .from(sales)
    .where(and(eq(sales.customerId, customerId), eq(sales.status, "completed"), gte(sales.onAccount, "0.01")));
  const credits = await tx
    .select({
      id: sales.id,
      date: sql<string>`to_char(${sales.soldAt} at time zone 'Africa/Nairobi', 'YYYY-MM-DD')`,
      number: invoiceNumberSql,
      invoice: sql<string>`(select case when o.etims_invoice_no is not null then 'INV-' || lpad(o.etims_invoice_no::text, 6, '0') else 'S-' || upper(left(o.id::text, 8)) end from pos.sales o where o.id = "pos"."sales"."original_sale_id")`,
      amount: sales.onAccount,
      at: sales.soldAt,
    })
    .from(sales)
    .where(and(eq(sales.customerId, customerId), eq(sales.status, "credit_note"), gte(sales.onAccount, "0.01")));
  const pays = await tx
    .select({ id: customerPayments.id, date: customerPayments.receivedOn, number: customerPayments.number, method: customerPayments.method, ref: customerPayments.reference, amount: customerPayments.amount, at: customerPayments.createdAt })
    .from(customerPayments)
    .where(and(eq(customerPayments.customerId, customerId), eq(customerPayments.status, "posted")));

  const all = [
    ...invoices.map((i) => ({ date: i.date, kind: "invoice" as const, id: i.id, number: i.number, detail: i.dueDate ? `Due ${i.dueDate}` : "", amount: Number(i.amount), at: i.at })),
    ...credits.map((c) => ({ date: c.date, kind: "credit" as const, id: c.id, number: c.number, detail: `Goods returned from ${c.invoice}`, amount: -Number(c.amount), at: c.at })),
    ...pays.map((p) => ({ date: p.date, kind: "payment" as const, id: p.id, number: p.number, detail: [p.method, p.ref].filter(Boolean).join(" "), amount: -Number(p.amount), at: p.at })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.at.getTime() - b.at.getTime());

  const opening = round2(all.filter((e) => e.date < from).reduce((s, e) => s + e.amount, 0));
  let running = opening;
  const entries: CustomerStatementEntry[] = all
    .filter((e) => e.date >= from && e.date <= to)
    .map(({ at: _at, ...e }) => {
      running = round2(running + e.amount);
      return { ...e, balance: running };
    });
  const ageing = (await receivablesAgeing(tx, to)).find((r) => r.customerId === customerId) ?? null;
  return { customer, from, to, opening, entries, closing: running, ageing };
}
