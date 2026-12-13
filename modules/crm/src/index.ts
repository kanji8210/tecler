import { defineModule } from "@tecler/platform";
import { z } from "zod";

/** CRM, first slice: a customer register used on invoices and delivery notes. */
export const crmModule = defineModule({
  id: "crm",
  name: "TECLER CRM",
  description: "Customer register. Credit book and loyalty come next.",
  minPlan: "duka",
  core: true,
  levels: {
    read: "Look up customers",
    user: "Register customers and edit their details",
    manager: "Set credit limits",
    admin: "CRM settings",
  },
  defaults: { manager: "manager", supervisor: "user", cashier: "user", accountant: "read" },
  permissions: { "crm.view": "read", "crm.edit": "user", "crm.credit": "manager" },
  nav: [{ label: "Customers", href: "/app/customers", icon: "Contact", minLevel: "read" }],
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
});
export type CustomerInput = z.input<typeof customerInput>;
