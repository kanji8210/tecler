import { customers, desc, eq, sql, type TenantTx } from "@tecler/db";
import { customerInput, type CustomerInput } from "./index";

export async function createCustomer(tx: TenantTx, orgId: string, raw: CustomerInput, createdBy?: string, allowCredit = false) {
  const c = customerInput.parse(raw);
  const [row] = await tx
    .insert(customers)
    .values({ orgId, ...c, creditLimit: allowCredit && c.creditLimit != null ? c.creditLimit.toFixed(2) : null, createdBy: createdBy ?? null })
    .returning();
  return row!;
}

export async function listCustomers(tx: TenantTx, search?: string) {
  const where = search
    ? sql`${customers.active} and (${customers.name} ilike ${"%" + search + "%"} or ${customers.phone} like ${"%" + search.replace(/\D/g, "").replace(/^0/, "") + "%"} or ${customers.kraPin} = ${search.toUpperCase()})`
    : eq(customers.active, true);
  return tx.select().from(customers).where(where).orderBy(desc(customers.createdAt)).limit(300);
}
export * from "./accounts";
