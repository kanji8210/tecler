# Architecture

One Progressive Web App for every device, wrapped in Capacitor only for Android POS terminals with built-in printers and for the Play Store.

```
Shop device (PWA)                    TECLER cloud                    Outside
  Scanner/printer/scale                Sync API          <-->        Other devices
  Till screen                          eTIMS service     <-->        KRA eTIMS
  Local database (Dexie/IndexedDB)     Payments hub      <-->        M-Pesa, Pesapal, cards
  Sync queue  <------ online ------>   Analytics          -->        Owner, WhatsApp, accounting
```

## Rules

1. **Offline-first.** Every sale is written to the device database before anything else. IDs are UUIDs made on the device.
2. **Outbox.** Unsynced sales are pushed when online; the server is idempotent by sale id.
3. **eTIMS signing happens in the cloud** through an outbox job. The gapless KRA invoice number is assigned when signing, never at checkout.
4. **Line totals are rounded first, then summed** (`@tecler/core`), so they always tie to header totals as eTIMS requires.
5. **Payments use adapters** (`@tecler/payments`). Merchants bring their own gateway keys; TECLER never holds their money.
6. **Stock is stored as movements** (sold, received, transferred, adjusted), which merge cleanly after offline periods.

## Modules

Each business area is a module under `modules/` with:

- a **manifest** (`defineModule` in `@tecler/platform`): id, lowest plan, modules it requires, permissions, navigation entries and the events it emits
- its own **Postgres schema** (`inventory`, `pos`, later `procurement`, `crm`, ...)
- **server services** (`server.ts`) that take a tenant transaction, so they can only touch the current shop's rows

Modules do not import each other's tables to react to things. They write events to `core.events` (an outbox) in the same transaction, and a worker hands them to other modules. The one exception is a declared dependency: POS requires Inventory and calls `recordMovement` directly so a sale and its stock change commit together.

The registry in `apps/web/lib/modules.ts` decides which modules a shop sees, from its plan (`duka`, `biashara`, `supermarket`) and `core.org_settings.enabled_modules`.

## Access rights

Modelled on Odoo: each module declares access levels (none, read, user, manager, admin), what they mean, and a default per role. A person's level in a module is the owner's override if set, otherwise the role default; owners are admin everywhere. Menus and `can(shop, "pos.refund")` checks come from the registry. See [conception/05-users-and-access.md](conception/05-users-and-access.md).

## Repo layout

| Path | What |
| --- | --- |
| `apps/web` | Next.js 16 app: back office, offline till (`/till`), auth and sync API routes, Serwist service worker |
| `modules/pos` | Sales, payments, invoice counters, sync input validation |
| `modules/inventory` | Products and the stock movement ledger |
| `modules/settings` | Users, departments, access rights, integrations (encrypted keys), audit log |
| `packages/platform` | Module registry, plans and role permissions |
| `packages/db` | Drizzle schema, SQL migrations, `withTenant` |
| `packages/core` | Shared types and tax calculations, with tests |
| `packages/etims` | KRA eTIMS OSCU client and payload mapping |
| `packages/payments` | Gateway adapter interface and M-Pesa stub |
| `brand` | Wordmark files and brand colours |

## Stack

Next.js 16 (App Router), React 19, Tailwind 4, Better Auth (organization plugin) for shops, staff and roles, Drizzle ORM on Postgres, Serwist for the service worker, Dexie for the till's on-device database, Vitest and PGlite for tests.

## Dashboards by role

Everyone lands on `/app`, which picks a dashboard for the person's role (`apps/web/lib/role-dashboards.ts`, views in `apps/web/app/app/_dashboards`):

| Role | Dashboard |
| --- | --- |
| Owner, manager | The whole business: today's sales, 7-day trend, payment mix, setup steps, running low, and an Insights snapshot (best sellers, reorder count, dead stock, gross profit) |
| Supervisor | The floor today: sales by hour, each cashier's receipts and sales, refunds from the last 7 days, KRA signing backlog, running low |
| Cashier | Their own day: sales after refunds, receipts, items, average receipt, payments taken by method (for counting the drawer), recent sales, out-of-stock items to flag |
| Stock clerk | Reorder now (from the forecasts), deliveries today, products missing a barcode, KRA item code or cost, negative stock to count, recent stock movements, dead stock |
| Accountant | Month to date: sales against the same days last month, VAT by tax type, gross profit, payments by method, eTIMS status, daily totals |

Sections still follow access rights, so a role with a custom override sees only what its permissions allow. Owners can preview any role's dashboard with the "View as" strip (`/app?as=cashier`), using their own shop's data.
