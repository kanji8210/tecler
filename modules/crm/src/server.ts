import { customers, dbFault, desc, eq, sql, type TenantTx } from "@tecler/db";
import { CrmError } from "./accounts";
import { customerInput, showPhone, type CustomerInput } from "./index";

export async function createCustomer(tx: TenantTx, orgId: string, raw: CustomerInput, createdBy?: string, allowCredit = false) {
  const c = customerInput.parse(raw);
  if (c.phone) {
    // Look first, so the message can name the customer. The unique index still guards races.
    const [taken] = await tx.select({ name: customers.name }).from(customers).where(eq(customers.phone, c.phone)).limit(1);
    if (taken) throw new CrmError(`${showPhone(c.phone)} is already registered to “${taken.name}”. Search for them in the list, or use another number.`);
  }
  const [row] = await tx
    .insert(customers)
    .values({ orgId, ...c, creditLimit: allowCredit && c.creditLimit != null ? c.creditLimit.toFixed(2) : null, createdBy: createdBy ?? null })
    .returning();
  return row!;
}

/** True when two people registered the same phone number at the same moment. */
export function isDuplicatePhone(e: unknown): boolean {
  const f = dbFault(e);
  return f?.code === "23505" && f.constraint === "customers_org_phone_uq";
}

export async function listCustomers(tx: TenantTx, search?: string) {
  const where = search
    ? sql`${customers.active} and (${customers.name} ilike ${"%" + search + "%"} or ${customers.phone} like ${"%" + search.replace(/\D/g, "").replace(/^0/, "") + "%"} or ${customers.kraPin} = ${search.toUpperCase()})`
    : eq(customers.active, true);
  return tx.select().from(customers).where(where).orderBy(desc(customers.createdAt)).limit(300);
}
export * from "./accounts";
