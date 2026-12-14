<p align="center"><img src="brand/tecler-wordmark-light.svg" alt="TECLER" width="300"></p>

# TECLER

**Technology Enabled Commerce, Logistics & Enterprise Resource.** An offline-first, KRA eTIMS-compliant POS and business operating system for Kenyan dukas, mini-marts and supermarkets.

> Every Sale. Every Product. Every Branch.

## Status

Phase 1, the foundation. What works today:

- **One app for every device.** A Next.js 16 PWA that installs on phones, tablets, laptops and POS terminals.
- **Offline till** at `/till`. Products are cached on the device, sales are saved locally with a UUID and pushed to the server when the internet is back. Retries are safe. Without a database or sign-in it runs in demo mode.
- **Users and access, Odoo-style.** The owner adds staff with a role (owner, manager, supervisor, cashier, stock clerk, accountant), a department, branches, a till PIN, discount and refund limits, and per-app access rights. Every change goes to an audit log that can't be edited.
- **Dashboard.** Today's sales against yesterday, 7-day trend, payment mix, recent sales, low-stock alerts, setup checklist and quick actions.
- **Integrations.** Each shop connects its own M-Pesa (Daraja), Pesapal, card terminal, KRA eTIMS and SMS accounts. Keys are encrypted, and M-Pesa, Pesapal and SMS keys have a live connection test.
- **Back office.** Products with opening stock and reorder alerts, and stock levels.
- **Sections.** Each shop defines its own product sections (Fresh produce, Groceries, Household cleaning...) and moves products into them in bulk.
- **Sales reports.** Filter sales by date, branch, cashier, section, product, payment method (including split), sales or refunds, KRA status, or an M-Pesa code. Totals with refunds, discounts and margin, a comparison with the period before, a breakdown by day, hour, cashier, section, product, payment or branch, each sale's lines and payments, and CSV exports. Cashiers see only their own sales for today.
- **Analytics.** Per-product performance (sales speed and trend, margin, GMROI, sell-through, days of stock left, ABC×XYZ grades, dead stock), 14-day demand forecasts with a likely range, and Odoo-style min/max reorder suggestions with a CSV export. Forecasts rebuild nightly. See [docs/analytics.md](docs/analytics.md).
- **Buying.** Supplier register, purchase orders (LPO), goods received notes and returns to suppliers that wait for the supplier's credit.
- **Spoilage and breakages.** Write-offs with a reason and a loss summary, and breakages charged to staff with their explanation on record.
- **Registration.** Shop profile (KRA PIN, registered name, contacts), branches, suppliers and customers.
- **Documents.** Printable LPO, GRN, return note, write-off note, staff charge note, receipt, tax invoice, credit note and delivery note, with gapless numbers. See [docs/shop-management.md](docs/shop-management.md).
- **Modules.** POS, Inventory, Procurement, CRM (customers) and Analytics are live. Accounting is next.
- **Postgres with row-level security.** One database, every table scoped to a shop. Tested so one shop can never read or write another's data.
- **Tax engine** for eTIMS tax types A to E, gapless invoice numbers per branch, credit notes instead of deletes.
- eTIMS OSCU payload builder and an M-Pesa adapter stub (sandbox, not yet certified).

## Getting started

Needs Node 22+, pnpm 10 and Postgres 15+.

```bash
pnpm install
cp .env.example apps/web/.env.local   # then fill in DATABASE_URL and BETTER_AUTH_SECRET
pnpm db:migrate                       # creates the tables and security policies
pnpm dev                              # http://localhost:3000
pnpm test                             # unit and database tests (database tests use in-memory PGlite)
```

Without `DATABASE_URL` the app still builds and runs: the back office shows a setup page and the till runs in demo mode.

See [docs/database.md](docs/database.md) for the database role setup, and [docs/deploy-vercel.md](docs/deploy-vercel.md) to deploy on Vercel with its Postgres database.

## Layout

```
apps/web            Next.js app: back office, till, API routes, service worker
modules/pos         Sales, payments, invoice numbers, sync
modules/inventory   Products, stock ledger, stock levels
modules/procurement Suppliers, purchase orders, goods received, returns to supplier
modules/crm         Customer register
modules/settings    Users, departments, access rights, integrations, audit log
packages/platform   Module registry: plans, dependencies, permissions, navigation
packages/db         Drizzle schema, migrations, tenant helper
packages/core       Tax and sale totals (shared by till and server)
packages/etims      KRA eTIMS OSCU client and payload builder
packages/payments   Payment gateway interface and M-Pesa adapter
```

## Docs

- [Architecture](docs/architecture.md)
- [Database and security](docs/database.md)
- [Deploying on Vercel](docs/deploy-vercel.md)
- [Analytics and forecasting](docs/analytics.md)
- [Running a whole shop: coverage and gaps](docs/shop-management.md)
- [Conception documents](docs/conception/README.md)
- [Tax and market requirements](docs/research.md)
- [Brand](brand/README.md)

## Next steps

1. eTIMS sandbox: device initialisation, item registration, signing sales, QR receipts
2. M-Pesa Daraja STK push and payment confirmation
3. Camera barcode scanning and receipt printing (Bluetooth, USB, network)
4. Events worker (pg-boss)
5. Stock takes, branch transfers and shifts with cash-up (see [docs/shop-management.md](docs/shop-management.md) for the full list)
