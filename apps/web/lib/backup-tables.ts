import { PgTable, getTableConfig, schema } from "@tecler/db";

/** Shop tables that aren't the shop's records: saved keys, TECLER's own working data and things it can work out again. */
export const NOT_IN_BACKUP = new Set([
  "core.integrations", "core.events", "core.document_counters", "core.devices", "core.backups", "core.coupon_redemptions",
  "core.platform_audit", "inventory.demand_forecasts", "pos.invoice_counters", "pos.payment_requests",
  // Pictures don't fit in a spreadsheet. The notes themselves, with who received the goods, are copied.
  "pos.delivery_proofs",
]);
/** Never copied, or the same in every row. */
const HIDDEN_COLUMNS = new Set(["org_id", "pin_hash"]);

/** Ids get a readable column next to them, so the sheets make sense on their own. */
const NAMES: Record<string, { as: string; from: string }> = {
  branch_id: { as: "branch", from: "core.branches" },
  product_id: { as: "product", from: "inventory.products" },
  section_id: { as: "section", from: "inventory.sections" },
  customer_id: { as: "customer", from: "core.customers" },
  supplier_id: { as: "supplier", from: "inventory.suppliers" },
  department_id: { as: "department", from: "core.departments" },
  user_id: { as: "person", from: 'public."user"' },
  cashier_id: { as: "cashier", from: 'public."user"' },
  created_by: { as: "created_by_name", from: 'public."user"' },
  received_by: { as: "received_by_name", from: 'public."user"' },
  closed_by: { as: "closed_by_name", from: 'public."user"' },
};
const ORDER = ["sold_at", "opened_at", "received_at", "created_at", "at", "sale_id", "name"];

export interface Sheet { file: string; columns: string[]; query: string }

/** One sheet for every shop table in the schema, so a table added later is backed up without anyone remembering to. */
export function backupSheets(): Sheet[] {
  const sheets = (Object.values(schema) as unknown[])
    .filter((t): t is PgTable => t instanceof PgTable)
    .map((t) => getTableConfig(t))
    .filter((t) => t.columns.some((c) => c.name === "org_id") && !NOT_IN_BACKUP.has(`${t.schema}.${t.name}`))
    .map((t): Sheet => {
      const columns: string[] = [];
      const select: string[] = [];
      for (const { name } of t.columns) {
        if (HIDDEN_COLUMNS.has(name)) continue;
        const label = NAMES[name];
        if (label && !t.columns.some((c) => c.name === label.as)) {
          columns.push(label.as);
          select.push(`(select n.name from ${label.from} n where n.id = t."${name}") as "${label.as}"`);
        }
        columns.push(name);
        select.push(`t."${name}"`);
      }
      if (t.name === "staff") {
        columns.unshift("email", "role");
        select.unshift('(select u.email from public."user" u where u.id = t.user_id) as "email"', "(select m.role from public.member m where m.user_id = t.user_id and m.organization_id = t.org_id limit 1) as role");
      }
      const order = ORDER.find((c) => t.columns.some((x) => x.name === c));
      // The policies already limit rows to this shop. Saying it again keeps a copy safe even where they don't apply.
      return { file: t.name === "org_settings" ? "shop" : t.name.replace(/_/g, "-"), columns, query: `select ${select.join(", ")} from "${t.schema}"."${t.name}" t where t.org_id = core.current_org_id()${order ? ` order by t."${order}"` : ""}` };
    });
  sheets.push({
    file: "stock-on-hand",
    columns: ["branch", "product", "barcode", "quantity"],
    query: `select b.name as branch, p.name as product, p.barcode, sum(m.quantity) as quantity from inventory.stock_movements m
      join core.branches b on b.id = m.branch_id join inventory.products p on p.id = m.product_id
      where m.org_id = core.current_org_id() group by 1, 2, 3 order by 1, 2`,
  });
  return sheets.sort((a, b) => a.file.localeCompare(b.file));
}
