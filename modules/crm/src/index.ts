import { defineModule } from "@tecler/platform";
import { z } from "zod";

/**
 * CRM: the customer register, invoices on credit, payments received from customers, what each
 * customer owes by age, and customer statements.
 */
export const crmModule = defineModule({
  id: "crm",
  name: "TECLER CRM",
  description: "Customer register, invoices on credit, payments received and customer statements.",
  minPlan: "duka",
  core: true,
  levels: {
    read: "Look up customers",
    user: "Register customers and edit their details",
    manager: "Set credit limits, issue invoices on credit and record customer payments",
    admin: "CRM settings",
  },
  defaults: { manager: "manager", supervisor: "user", cashier: "user", accountant: "read" },
  permissions: {
    "crm.view": "read",
    "crm.edit": "user",
    "crm.credit": "manager",
    /** See invoices, customer payments, balances owed and statements. */
    "crm.receivables": "read",
    /** Issue invoices on credit and record or void customer payments. */
    "crm.invoice": "manager",
  },
  nav: [
    { label: "Customers", href: "/app/customers", icon: "Contact", minLevel: "read" },
    { label: "Invoices", href: "/app/customers/invoices", icon: "FileText", minLevel: "read" },
    { label: "Customer payments", href: "/app/customers/payments", icon: "HandCoins", minLevel: "read" },
    { label: "Owed by customers", href: "/app/customers/receivables", icon: "Scale", minLevel: "read" },
  ],
  publishes: ["customer.invoice", "customer.payment"],
});

const optionalText = (max = 200) => z.string().trim().max(max).optional().nullable().transform((v) => (v ? v : null));

/** Normalise a Kenyan phone to 2547XXXXXXXX / 2541XXXXXXXX. */
export function normalisePhone(v: string): string | null {
  const d = v.replace(/\D/g, "");
  const m = d.match(/^(?:254|0)?([17]\d{8})$/);
  return m ? `254${m[1]}` : null;
}

export const customerInput = z.object({
  name: z.string().trim().min(2, "Enter the customer's name").max(160),
  phone: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((v, ctx) => {
      if (!v) return null;
      const n = normalisePhone(v);
      if (!n) ctx.addIssue({ code: "custom", message: "Phone should look like 0712 345 678" });
      return n;
    }),
  email: z.string().trim().toLowerCase().email("Enter a valid email").optional().nullable().or(z.literal("").transform(() => null)),
  kraPin: z.string().trim().toUpperCase().regex(/^[AP]\d{9}[A-Z]$/, "KRA PIN looks like A001234567Z").optional().nullable().or(z.literal("").transform(() => null)),
  address: optionalText(300),
  creditLimit: z.coerce.number().nonnegative().optional().nullable(),
  paymentTermsDays: z.coerce.number().int().min(0).max(365).default(30),
});
export type CustomerInput = z.input<typeof customerInput>;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a date");
const money = z.coerce.number().multipleOf(0.01, "Use at most two decimals");

export const customerInvoiceInput = z.object({
  branchId: z.string().uuid(),
  customerId: z.string().uuid({ message: "Choose the customer" }),
  /** Leave empty to use the customer's payment terms. */
  dueDate: isoDate.optional().nullable().or(z.literal("").transform(() => null)),
  lines: z
    .array(
      z.object({
        productId: z.string().uuid(),
        quantity: z.coerce.number().positive("Quantity must be more than zero"),
        /** Leave empty to use the product's selling price. */
        unitPrice: money.nonnegative().optional().nullable(),
        discount: money.nonnegative().optional().nullable(),
      }),
    )
    .min(1, "Add at least one product"),
});
export type CustomerInvoiceInput = z.input<typeof customerInvoiceInput>;

export const RECEIPT_METHODS = {
  mpesa: "M-Pesa",
  cash: "Cash",
  bank: "Bank transfer",
  cheque: "Cheque",
  card: "Card",
} as const;
export type ReceiptMethod = keyof typeof RECEIPT_METHODS;

export const customerPaymentInput = z.object({
  customerId: z.string().uuid({ message: "Choose the customer" }),
  receivedOn: isoDate,
  method: z.enum(Object.keys(RECEIPT_METHODS) as [ReceiptMethod, ...ReceiptMethod[]]),
  reference: optionalText(60),
  amount: money.positive("Enter the amount received"),
  /** Invoices this payment settles. Leave empty to settle the oldest first. */
  allocations: z.array(z.object({ saleId: z.string().uuid(), amount: money.positive() })).default([]),
  note: optionalText(500),
});
export type CustomerPaymentInput = z.input<typeof customerPaymentInput>;
