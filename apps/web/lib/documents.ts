import "server-only";
import {
  and, branches, customers, eq, goodsReceiptLines, goodsReceipts, orgSettings, organization, payments, products, purchaseOrderLines, purchaseOrders,
  saleLines, sales, staffCharges, stockAdjustmentLines, stockAdjustments, supplierReturnLines, supplierReturns, suppliers, user, type TenantTx,
} from "@tecler/db";
import { ADJUSTMENT_REASONS } from "@tecler/module-inventory";
import { PAYMENT_METHODS, RETURN_REASONS } from "@tecler/module-procurement";
import { getSupplierPayment, supplierStatement } from "@tecler/module-procurement/server";
import { RECEIPT_METHODS } from "@tecler/module-crm";
import { customerStatement, getCustomerPayment } from "@tecler/module-crm/server";
import { getShift } from "@tecler/module-pos/till";
import { fmtDate, fmtDateTime } from "./options";
import { CHARGE_STATUS, PO_STATUS, RETURN_STATUS } from "./labels";
import { kes } from "./utils";

/** Everything a printed document needs. One layout renders them all. */
export interface DocModel {
  title: string;
  number: string;
  date: string;
  /** "receipt" prints 80mm wide for thermal printers; "a4" for everything else. */
  format: "a4" | "receipt";
  party?: { label: string; name: string; lines: string[] };
  meta: [string, string][];
  columns: { key: string; label: string; align?: "right" }[];
  rows: Record<string, string>[];
  totals: [string, string][];
  notes?: string | null;
  signatures: string[];
  footer?: string | null;
}

export interface Letterhead {
  name: string;
  legalName: string | null;
  kraPin: string | null;
  vatRegistered: boolean;
  address: string | null;
  phone: string | null;
  email: string | null;
  receiptFooter: string | null;
  branch?: string;
}

export const DOC_KINDS = ["purchase-order", "goods-receipt", "supplier-return", "supplier-payment", "supplier-statement", "customer-payment", "customer-statement", "stock-adjustment", "staff-charge", "sale", "shift"] as const;
export type DocKind = (typeof DOC_KINDS)[number];

/** Permission needed to open each kind of document. */
export const DOC_PERMISSION: Record<DocKind, string> = {
  "purchase-order": "procurement.view",
  "goods-receipt": "procurement.view",
  "supplier-return": "procurement.view",
  "supplier-payment": "procurement.payables",
  "supplier-statement": "procurement.payables",
  "customer-payment": "crm.receivables",
  "customer-statement": "crm.receivables",
  "stock-adjustment": "inventory.write_off",
  "staff-charge": "inventory.charge_staff",
  sale: "pos.reports",
  shift: "pos.shift_close",
};

export async function letterhead(tx: TenantTx, orgId: string, branchId?: string): Promise<Letterhead> {
  const [org] = await tx.select({ name: organization.name }).from(organization).where(eq(organization.id, orgId)).limit(1);
  const [s] = await tx.select().from(orgSettings).limit(1);
  const [b] = branchId ? await tx.select({ name: branches.name }).from(branches).where(eq(branches.id, branchId)).limit(1) : [];
  return {
    name: org?.name ?? "My shop",
    legalName: s?.legalName ?? null,
    kraPin: s?.kraPin ?? null,
    vatRegistered: s?.vatRegistered ?? false,
    address: s?.address ?? null,
    phone: s?.phone ?? null,
    email: s?.email ?? null,
    receiptFooter: s?.receiptFooter ?? null,
    branch: b?.name,
  };
}

const n = (v: string | number | null | undefined) => Number(v ?? 0);
const qty = (v: string | number) => String(Number(v));
const money = (v: string | number) => kes(n(v));

async function supplierParty(tx: TenantTx, id: string, label: string) {
  const [s] = await tx.select().from(suppliers).where(eq(suppliers.id, id)).limit(1);
  return { label, name: s?.name ?? "Unknown supplier", lines: [s?.address, s?.phone, s?.email, s?.kraPin && `KRA PIN ${s.kraPin}`].filter(Boolean) as string[] };
}

async function customerParty(tx: TenantTx, id: string, label: string) {
  const [c] = await tx.select().from(customers).where(eq(customers.id, id)).limit(1);
  return { label, name: c?.name ?? "Customer", lines: [c?.address, c?.phone && `0${c.phone.slice(3)}`, c?.email, c?.kraPin && `KRA PIN ${c.kraPin}`].filter(Boolean) as string[] };
}

async function personName(tx: TenantTx, id: string | null) {
  if (!id) return "—";
  const [u] = await tx.select({ name: user.name }).from(user).where(eq(user.id, id)).limit(1);
  return u?.name ?? "—";
}

/** Load a document by kind and id, or null if this shop has no such document. */
export async function loadDocument(
  tx: TenantTx,
  orgId: string,
  kind: DocKind,
  id: string,
  as?: string,
  range: { from?: string; to?: string } = {},
): Promise<{ doc: DocModel; head: Letterhead } | null> {
  switch (kind) {
    case "customer-payment": {
      const found = await getCustomerPayment(tx, id);
      if (!found) return null;
      const { payment: p, invoices } = found;
      const onAccount = n(p.amount) - invoices.reduce((s, i) => s + n(i.amount), 0);
      return {
        head: await letterhead(tx, orgId),
        doc: {
          title: p.status === "void" ? "Payment Receipt (VOID)" : "Payment Receipt",
          number: p.number,
          date: fmtDate(p.receivedOn),
          format: "a4",
          party: await customerParty(tx, p.customerId, "Received from"),
          meta: [["Paid by", RECEIPT_METHODS[p.method as keyof typeof RECEIPT_METHODS] ?? p.method], ["Reference", p.reference ?? "—"]],
          columns: [{ key: "inv", label: "Invoice" }, { key: "date", label: "Invoice date" }, { key: "total", label: "Invoice total", align: "right" }, { key: "amount", label: "Paid now", align: "right" }],
          rows: invoices.map((i) => ({ inv: i.number, date: fmtDate(i.soldAt), total: money(i.total), amount: money(i.amount) })),
          totals: [...(onAccount > 0.005 ? ([["Kept on your account", kes(onAccount)]] as [string, string][]) : []), ["Amount received", money(p.amount)]],
          notes: p.note,
          signatures: ["Received by"],
          footer: "Thank you for your payment.",
        },
      };
    }
    case "customer-statement": {
      const st = await customerStatement(tx, id, range).catch(() => null);
      if (!st) return null;
      const a = st.ageing;
      return {
        head: await letterhead(tx, orgId),
        doc: {
          title: "Statement of Account",
          number: st.customer.name,
          date: `${fmtDate(st.from)} to ${fmtDate(st.to)}`,
          format: "a4",
          party: await customerParty(tx, st.customer.id, "Customer"),
          meta: [["Payment terms", `${st.customer.paymentTermsDays} days`], ["Opening balance", kes(st.opening)]],
          columns: [{ key: "date", label: "Date" }, { key: "doc", label: "Document" }, { key: "detail", label: "Details" }, { key: "charge", label: "Invoiced", align: "right" }, { key: "paid", label: "Paid", align: "right" }, { key: "balance", label: "Balance", align: "right" }],
          rows: st.entries.map((e) => ({
            date: fmtDate(e.date),
            doc: `${e.kind === "invoice" ? "Invoice" : "Payment"} ${e.number}`,
            detail: e.kind === "payment" ? e.detail.replace(/^(\w+)/, (m) => RECEIPT_METHODS[m as keyof typeof RECEIPT_METHODS] ?? m) : e.detail.replace(/^Due (.+)$/, (_m, d: string) => `Due ${fmtDate(d)}`),
            charge: e.amount > 0 ? kes(e.amount) : "",
            paid: e.amount < 0 ? kes(-e.amount) : "",
            balance: kes(e.balance),
          })),
          totals: [
            ...(a
              ? ([
                  ["Not yet due", kes(a.notDue)],
                  ["1–30 days overdue", kes(a.days1to30)],
                  ["31–60 days overdue", kes(a.days31to60)],
                  ["Over 60 days overdue", kes(a.days61to90 + a.over90)],
                ] as [string, string][])
              : []),
            ["Balance due", kes(st.closing)],
          ],
          notes: "A negative balance means you have paid ahead. Please tell us of any difference within 14 days.",
          signatures: [],
          footer: null,
        },
      };
    }
    case "supplier-payment": {
      const found = await getSupplierPayment(tx, id);
      if (!found) return null;
      const { payment: p, bills } = found;
      const allocated = bills.reduce((s, b) => s + n(b.amount), 0);
      const onAccount = n(p.amount) - allocated;
      return {
        head: await letterhead(tx, orgId),
        doc: {
          title: p.status === "void" ? "Payment Voucher (VOID)" : "Payment Voucher",
          number: p.number,
          date: fmtDate(p.paidOn),
          format: "a4",
          party: await supplierParty(tx, p.supplierId, "Paid to"),
          meta: [["Paid by", PAYMENT_METHODS[p.method as keyof typeof PAYMENT_METHODS] ?? p.method], ["Reference", p.reference ?? "—"]],
          columns: [{ key: "bill", label: "Our bill" }, { key: "inv", label: "Your invoice" }, { key: "date", label: "Invoice date" }, { key: "total", label: "Invoice total", align: "right" }, { key: "amount", label: "Paid now", align: "right" }],
          rows: bills.map((b) => ({ bill: b.number, inv: b.supplierInvoiceNo, date: fmtDate(b.invoiceDate), total: money(b.total), amount: money(b.amount) })),
          totals: [...(onAccount > 0.005 ? ([["Held on account", kes(onAccount)]] as [string, string][]) : []), ["Amount paid", money(p.amount)]],
          notes: p.note,
          signatures: ["Prepared by", "Approved by", "Received by (supplier)"],
        },
      };
    }
    case "supplier-statement": {
      const st = await supplierStatement(tx, id, range).catch(() => null);
      if (!st) return null;
      const label = { bill: "Invoice", payment: "Payment", credit: "Credit note" } as const;
      const a = st.ageing;
      return {
        head: await letterhead(tx, orgId),
        doc: {
          title: "Statement of Account",
          number: st.supplier.name,
          date: `${fmtDate(st.from)} to ${fmtDate(st.to)}`,
          format: "a4",
          party: await supplierParty(tx, st.supplier.id, "Supplier"),
          meta: [["Payment terms", st.supplier.paymentTermsDays ? `${st.supplier.paymentTermsDays} days` : "Cash on delivery"], ["Opening balance", kes(st.opening)]],
          columns: [{ key: "date", label: "Date" }, { key: "doc", label: "Document" }, { key: "detail", label: "Details" }, { key: "charge", label: "Invoiced", align: "right" }, { key: "paid", label: "Paid / credited", align: "right" }, { key: "balance", label: "Balance", align: "right" }],
          rows: st.entries.map((e) => ({
            date: fmtDate(e.date),
            doc: `${label[e.kind]} ${e.number}`,
            detail: e.kind === "payment" ? e.detail.replace(/^(\w+)/, (m) => PAYMENT_METHODS[m as keyof typeof PAYMENT_METHODS] ?? m) : e.detail,
            charge: e.amount > 0 ? kes(e.amount) : "",
            paid: e.amount < 0 ? kes(-e.amount) : "",
            balance: kes(e.balance),
          })),
          totals: [
            ...(a
              ? ([
                  ["Not yet due", kes(a.notDue)],
                  ["1–30 days overdue", kes(a.days1to30)],
                  ["31–60 days overdue", kes(a.days31to60)],
                  ["Over 60 days overdue", kes(a.days61to90 + a.over90)],
                ] as [string, string][])
              : []),
            ["Balance we owe", kes(st.closing)],
          ],
          notes: "A negative balance means we have paid in advance or hold a credit from you. Please tell us of any difference within 14 days.",
          signatures: [],
        },
      };
    }
    case "purchase-order": {
      const [po] = await tx.select().from(purchaseOrders).where(eq(purchaseOrders.id, id)).limit(1);
      if (!po) return null;
      const lines = await tx
        .select({ name: products.name, unit: products.unit, barcode: products.barcode, quantity: purchaseOrderLines.quantity, unitCost: purchaseOrderLines.unitCost })
        .from(purchaseOrderLines).innerJoin(products, eq(products.id, purchaseOrderLines.productId)).where(eq(purchaseOrderLines.poId, id));
      return {
        head: await letterhead(tx, orgId, po.branchId),
        doc: {
          title: "Local Purchase Order",
          number: po.number,
          date: fmtDate(po.createdAt),
          format: "a4",
          party: await supplierParty(tx, po.supplierId, "To supplier"),
          meta: [["Status", PO_STATUS[po.status]!], ["Deliver by", fmtDate(po.expectedAt)], ["Raised by", await personName(tx, po.createdBy)]],
          columns: [{ key: "item", label: "Item" }, { key: "code", label: "Barcode" }, { key: "qty", label: "Qty", align: "right" }, { key: "cost", label: "Unit cost", align: "right" }, { key: "amount", label: "Amount", align: "right" }],
          rows: lines.map((l) => ({ item: l.name, code: l.barcode ?? "", qty: `${qty(l.quantity)} ${l.unit}`, cost: money(l.unitCost), amount: kes(n(l.quantity) * n(l.unitCost)) })),
          totals: [["Order total", money(po.total)]],
          notes: po.note,
          signatures: ["Authorised by", "Received by supplier"],
        },
      };
    }
    case "goods-receipt": {
      const [g] = await tx.select().from(goodsReceipts).where(eq(goodsReceipts.id, id)).limit(1);
      if (!g) return null;
      const lines = await tx
        .select({ name: products.name, unit: products.unit, quantity: goodsReceiptLines.quantity, unitCost: goodsReceiptLines.unitCost, batchNo: goodsReceiptLines.batchNo, expiresOn: goodsReceiptLines.expiresOn })
        .from(goodsReceiptLines).innerJoin(products, eq(products.id, goodsReceiptLines.productId)).where(eq(goodsReceiptLines.receiptId, id));
      const [po] = g.poId ? await tx.select({ number: purchaseOrders.number }).from(purchaseOrders).where(eq(purchaseOrders.id, g.poId)).limit(1) : [];
      return {
        head: await letterhead(tx, orgId, g.branchId),
        doc: {
          title: "Goods Received Note",
          number: g.number,
          date: fmtDateTime(g.receivedAt),
          format: "a4",
          party: await supplierParty(tx, g.supplierId, "From supplier"),
          meta: [["Purchase order", po?.number ?? "—"], ["Supplier invoice", g.supplierInvoiceNo ?? "—"], ["Delivery note", g.deliveryNoteNo ?? "—"], ["Received by", await personName(tx, g.receivedBy)]],
          columns: [{ key: "item", label: "Item" }, { key: "batch", label: "Batch / expiry" }, { key: "qty", label: "Qty", align: "right" }, { key: "cost", label: "Unit cost", align: "right" }, { key: "amount", label: "Amount", align: "right" }],
          rows: lines.map((l) => ({ item: l.name, batch: [l.batchNo, l.expiresOn].filter(Boolean).join(" · "), qty: `${qty(l.quantity)} ${l.unit}`, cost: money(l.unitCost), amount: kes(n(l.quantity) * n(l.unitCost)) })),
          totals: [["Value received", money(g.total)]],
          notes: g.note,
          signatures: ["Delivered by (driver)", "Received and checked by"],
        },
      };
    }
    case "supplier-return": {
      const [r] = await tx.select().from(supplierReturns).where(eq(supplierReturns.id, id)).limit(1);
      if (!r) return null;
      const lines = await tx
        .select({ name: products.name, unit: products.unit, quantity: supplierReturnLines.quantity, unitCost: supplierReturnLines.unitCost })
        .from(supplierReturnLines).innerJoin(products, eq(products.id, supplierReturnLines.productId)).where(eq(supplierReturnLines.returnId, id));
      return {
        head: await letterhead(tx, orgId, r.branchId),
        doc: {
          title: "Goods Return Note / Debit Note",
          number: r.number,
          date: fmtDate(r.createdAt),
          format: "a4",
          party: await supplierParty(tx, r.supplierId, "Returned to"),
          meta: [["Reason", RETURN_REASONS[r.reason as keyof typeof RETURN_REASONS] ?? r.reason], ["Status", RETURN_STATUS[r.status] ?? r.status], ["Supplier credit note", r.supplierCreditRef ?? "—"]],
          columns: [{ key: "item", label: "Item" }, { key: "qty", label: "Qty", align: "right" }, { key: "cost", label: "Unit cost", align: "right" }, { key: "amount", label: "Amount", align: "right" }],
          rows: lines.map((l) => ({ item: l.name, qty: `${qty(l.quantity)} ${l.unit}`, cost: money(l.unitCost), amount: kes(n(l.quantity) * n(l.unitCost)) })),
          totals: [["Amount to be credited", money(r.total)]],
          notes: [r.note, "Please issue a credit note or replace these goods, quoting this number."].filter(Boolean).join("\n"),
          signatures: ["Released by", "Received by supplier's representative"],
        },
      };
    }
    case "stock-adjustment": {
      const [a] = await tx.select().from(stockAdjustments).where(eq(stockAdjustments.id, id)).limit(1);
      if (!a) return null;
      const lines = await tx
        .select({ name: products.name, unit: products.unit, quantity: stockAdjustmentLines.quantity, unitCost: stockAdjustmentLines.unitCost })
        .from(stockAdjustmentLines).innerJoin(products, eq(products.id, stockAdjustmentLines.productId)).where(eq(stockAdjustmentLines.adjustmentId, id));
      return {
        head: await letterhead(tx, orgId, a.branchId),
        doc: {
          title: "Stock Write-off Note",
          number: a.number,
          date: fmtDateTime(a.createdAt),
          format: "a4",
          meta: [["Reason", ADJUSTMENT_REASONS[a.reason].label], ["Recorded by", await personName(tx, a.createdBy)], ["Responsible", await personName(tx, a.responsibleUserId)]],
          columns: [{ key: "item", label: "Item" }, { key: "qty", label: "Qty", align: "right" }, { key: "cost", label: "Unit cost", align: "right" }, { key: "amount", label: "Value", align: "right" }],
          rows: lines.map((l) => ({ item: l.name, qty: `${qty(l.quantity)} ${l.unit}`, cost: money(l.unitCost), amount: kes(n(l.quantity) * n(l.unitCost)) })),
          totals: [["Total at cost", money(a.totalCost)]],
          notes: a.note,
          signatures: ["Recorded by", "Approved by (manager)"],
        },
      };
    }
    case "staff-charge": {
      const [c] = await tx.select().from(staffCharges).where(eq(staffCharges.id, id)).limit(1);
      if (!c) return null;
      return {
        head: await letterhead(tx, orgId, c.branchId ?? undefined),
        doc: {
          title: "Staff Charge Note",
          number: `SC-${c.id.slice(0, 8).toUpperCase()}`,
          date: fmtDate(c.createdAt),
          format: "a4",
          party: { label: "Charged to", name: await personName(tx, c.userId), lines: [] },
          meta: [["Status", CHARGE_STATUS[c.status] ?? c.status], ["Settled", fmtDate(c.settledAt)]],
          columns: [{ key: "what", label: "Loss" }, { key: "amount", label: "Amount", align: "right" }],
          rows: [{ what: c.reason, amount: money(c.amount) }],
          totals: [["Amount charged", money(c.amount)]],
          notes: `Staff member's explanation: ${c.staffResponse ?? "(not yet recorded)"}\n\nUnder the Employment Act a deduction for loss is only lawful where the loss was caused by the employee's wilful default and they have had a chance to explain. Total deductions may not exceed two-thirds of wages.`,
          signatures: ["Staff member", "Manager"],
        },
      };
    }
    case "shift": {
      const z = await getShift(tx, id);
      if (!z || z.status !== "closed") return null;
      const head = await letterhead(tx, orgId, z.branchId);
      const t = z.totals;
      const v = z.cashVariance ?? 0;
      const label: Record<string, string> = { cash: "Cash", mpesa: "M-Pesa", card: "Card", credit: "On account" };
      return {
        head,
        doc: {
          title: "Z-Report",
          number: z.number,
          date: fmtDateTime(z.closedAt),
          format: "receipt",
          meta: [["Cashier", z.cashierName ?? "—"], ["Opened", fmtDateTime(z.openedAt)], ["Closed", fmtDateTime(z.closedAt)], ["Closed by", z.closedByName ?? "—"]],
          columns: [{ key: "item", label: "Takings" }, { key: "amount", label: "KES", align: "right" }],
          rows: [
            { item: `Sales (${t.salesCount})`, amount: money(t.salesTotal) },
            { item: `Refunds (${t.refundsCount})`, amount: `−${money(t.refundsTotal)}` },
            ...Object.keys(label).map((k) => ({ item: label[k]!, amount: money(t.byMethod[k] ?? 0) })),
          ],
          totals: [
            ["Float", money(z.openingFloat)],
            ["Cash expected", money(z.expectedCash)],
            ["Cash counted", money(z.countedCash ?? 0)],
            [v < 0 ? "Short" : v > 0 ? "Over" : "Difference", money(Math.abs(v))],
          ],
          notes: z.note,
          signatures: ["Cashier", "Supervisor"],
        },
      };
    }
    case "sale": {
      const [s] = await tx.select().from(sales).where(eq(sales.id, id)).limit(1);
      if (!s) return null;
      const lines = await tx.select().from(saleLines).where(eq(saleLines.saleId, id)).orderBy(saleLines.lineNo);
      const pays = await tx.select().from(payments).where(eq(payments.saleId, id));
      const [cust] = s.customerId
        ? await tx.select().from(customers).where(eq(customers.id, s.customerId)).limit(1)
        : s.buyerPin ? await tx.select().from(customers).where(and(eq(customers.kraPin, s.buyerPin), eq(customers.active, true))).limit(1) : [];
      const owedNow = n(s.onAccount) - n(s.paidOnAccount);
      const head = await letterhead(tx, orgId, s.branchId);
      const kind = as === "invoice" || as === "delivery" ? as : "receipt";
      const isCredit = s.status === "credit_note";
      const title = isCredit ? "Credit Note" : kind === "invoice" ? (head.vatRegistered ? "Tax Invoice" : "Invoice") : kind === "delivery" ? "Delivery Note" : "Sales Receipt";
      const number = s.etimsInvoiceNo ? `INV-${String(s.etimsInvoiceNo).padStart(6, "0")}` : `S-${s.id.slice(0, 8).toUpperCase()}`;
      const party = s.buyerName || s.buyerPin || cust
        ? { label: kind === "delivery" ? "Deliver to" : "Bill to", name: cust?.name ?? s.buyerName ?? "Customer", lines: [cust?.address, cust?.phone && `0${cust.phone.slice(3)}`, s.buyerPin && `KRA PIN ${s.buyerPin}`].filter(Boolean) as string[] }
        : undefined;
      const etims = s.etimsReceipt as { rcptSign?: string; intrlData?: string; sdcId?: string } | null;
      if (kind === "delivery") {
        return {
          head,
          doc: {
            title, number: `DN-${number}`, date: fmtDateTime(s.soldAt), format: "a4", party,
            meta: [["Invoice", number]],
            columns: [{ key: "item", label: "Item" }, { key: "qty", label: "Qty", align: "right" }, { key: "check", label: "Received ✓", align: "right" }],
            rows: lines.map((l) => ({ item: l.name, qty: qty(l.quantity), check: "" })),
            totals: [["Items", String(lines.reduce((t, l) => t + n(l.quantity), 0))]],
            signatures: ["Delivered by", "Received in good order by (name, ID, signature)"],
          },
        };
      }
      return {
        head,
        doc: {
          title,
          number,
          date: fmtDateTime(s.soldAt),
          format: kind === "receipt" ? "receipt" : "a4",
          party,
          meta: [
            ["Paid by", pays.map((p) => `${p.method.toUpperCase()} ${money(p.amount)}${p.providerRef ? ` (${p.providerRef})` : ""}`).join(", ") || "—"],
            ["KRA eTIMS", s.etimsStatus === "signed" ? `Signed${etims?.sdcId ? ` · ${etims.sdcId}` : ""}` : s.etimsStatus === "pending" ? "Pending signature" : s.etimsStatus],
            ...(n(s.onAccount) > 0 && kind === "invoice"
              ? ([["Due date", fmtDate(s.dueDate)], ["Amount due", owedNow > 0.005 ? kes(owedNow) : "Paid in full"]] as [string, string][])
              : []),
          ],
          columns: [{ key: "item", label: "Item" }, { key: "qty", label: "Qty", align: "right" }, { key: "price", label: "Price", align: "right" }, { key: "amount", label: "Amount", align: "right" }],
          rows: lines.map((l) => ({ item: `${l.name} (${l.taxType})`, qty: qty(l.quantity), price: money(l.unitPrice), amount: money(l.total) })),
          totals: [["Taxable", money(s.totalTaxable)], ["VAT", money(s.totalTax)], [isCredit ? "Credit total" : "Total", money(s.total)]],
          notes: etims?.rcptSign ? `eTIMS receipt signature: ${etims.rcptSign}` : null,
          signatures: kind === "invoice" ? ["Issued by", "Customer"] : [],
          footer: head.receiptFooter,
        },
      };
    }
  }
}
