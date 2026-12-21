# Database and security

TECLER uses one Postgres database for every shop. Each shop is an `organization` (Better Auth), and every business table has an `org_id` column.

## Schemas

| Schema | Tables |
| --- | --- |
| `public` | Better Auth: `user`, `session`, `account`, `verification`, `organization`, `member`, `invitation` |
| `core` | `org_settings`, `branches`, `events` (outbox), `audit_log` (append-only), `departments`, `staff`, `staff_branches`, `staff_access`, `integrations` (encrypted keys), `customers`, `staff_charges`, `document_counters` |
| `inventory` | `products`, `stock_movements`, view `stock_levels`, `suppliers`, `purchase_orders`, `goods_receipts`, `supplier_returns`, `stock_adjustments` (each with `_lines`) |
| `pos` | `sales`, `sale_lines`, `payments`, `invoice_counters` |

## Row-level security

Migration `0001_row_level_security.sql` turns on and forces row-level security for every table in `core`, `inventory` and `pos`. The policy only shows and accepts rows where `org_id` equals the `app.org_id` setting.

Application code sets that value with `withTenant(db, orgId, work)`, which opens a transaction and runs `set_config('app.org_id', orgId, true)`. Outside `withTenant` the app sees no rows at all, so a forgotten filter returns nothing instead of another shop's data.

Tests in `modules/pos/test` check that one shop cannot read or write another shop's rows.

## Roles you need

Superusers and table owners with `BYPASSRLS` skip these policies. Use two roles:

```sql
-- Runs migrations and owns the tables.
create role tecler_owner login password 'change-me';
create database tecler owner tecler_owner;

-- Used by the app. Not a superuser, no BYPASSRLS.
create role tecler_app login password 'change-me';
```

After `pnpm db:migrate` (run with the owner's URL), grant the app role access:

```sql
grant usage on schema core, inventory, pos to tecler_app;
grant select, insert, update, delete on all tables in schema public, core, inventory, pos to tecler_app;
grant usage, select on all sequences in schema core, inventory, pos to tecler_app;
alter default privileges in schema core, inventory, pos grant select, insert, update, delete on tables to tecler_app;
```

Then point the app's `DATABASE_URL` at `tecler_app`.

Because the policies are `FORCE`d, the owner role is also filtered unless it is a superuser. Hosted providers (Neon, Supabase, RDS) usually give you a non-superuser owner, so the split above still matters.

## Analytics tables

Migrations `0006_analytics` and `0007_analytics_rls` add `inventory.reorder_rules` and `inventory.demand_forecasts`, both with the same shop isolation policy. They live in the `inventory` schema so the default privileges above already cover them. If your database was set up without `alter default privileges`, run the `grant select, insert, update, delete on all tables` line again after migrating.

## Shop management tables

Migrations `0011_shop_management` and `0012_shop_management_rls` add suppliers, purchasing, returns, write-offs, staff charges, customers and document counters, all with the same shop isolation policy. They live in the existing `core` and `inventory` schemas, so the grants above cover them; 0012 also grants them to `tecler_app` when that role exists.

## Background workers

The events worker reads `core.events` for every shop. Give it its own role with `BYPASSRLS`, or loop over shops and run each batch inside `withTenant`. Never give the web app's role `BYPASSRLS`.

## Money and stock

- Money is `numeric(14,2)`, in KES, VAT-inclusive on lines.
- Stock is never edited. Every change is a row in `inventory.stock_movements`, and `inventory.stock_levels` sums them.
- Sales are keyed by the UUID the till generates, so pushing the same sale twice is a no-op.
- Invoice numbers come from `pos.invoice_counters`, one gapless counter per branch, allocated inside the sale's transaction.

## Deploying on Vercel

The web app's `build` script runs migrations first when a database is configured (`DATABASE_URL_UNPOOLED`, else `DATABASE_URL`), then builds. Without a database it skips them, so previews still build.

Neon's owner role can bypass row-level security, so you don't point the app at it directly for shop data. Migration `0023_app_role` creates a `NOLOGIN` `tecler_app` role and lets the owner switch to it, and `withTenant()` switches every shop transaction to `tecler_app`. One connection string from Vercel is enough. See [deploy-vercel.md](deploy-vercel.md) for the full steps.

The same applies to any connection whose role isn't `tecler_app` but is allowed to `SET ROLE tecler_app`. When the app already connects as `tecler_app` (the local setup above), nothing changes.

## Shifts

Migrations `0019_shifts` and `0020_shifts_rls` add `pos.shifts`, one row per cashier shift, with the same shop isolation policy. Only one shift per cashier and branch can be open (a partial unique index). Sales are counted into a shift by cashier, branch and time, so sales made offline still land in the right shift once they sync; the totals are frozen on the row when the shift closes.
