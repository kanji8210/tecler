<p align="center"><img src="brand/tecler-wordmark-light.svg" alt="TECLER" width="300"></p>

# TECLER

**Technology Enabled Commerce, Logistics & Enterprise Resource.** An offline-first, KRA eTIMS-compliant POS and business operating system for Kenyan dukas, mini-marts and supermarkets.

> Every Sale. Every Product. Every Branch.

## Status

Phase 1, the foundation. What works today:

- **One app for every device.** A Next.js 16 PWA that installs on phones, tablets, laptops and POS terminals.
- **Offline till** at `/till`. Each device keeps its own database: products, prices and stock come down, sales are saved on the device with a UUID and go up on their own when the internet is back (also from a closed till on Chrome, through Background Sync). Retries are safe. Without a database or sign-in it runs in demo mode. See [docs/offline-sync.md](docs/offline-sync.md).
- **Email sign-up.** Owners sign up with their email and a password, get a link to confirm their email (a reminder stays on the dashboard until they do), and can reset a forgotten password by email. Emails go out through Gmail (or any SMTP) or Resend.
- **Platform admin** at `/admin` for the people running TECLER (emails in `SUPER_ADMIN_EMAILS`, confirmed): every shop with its owner, setup stage, products, tills, sales today and over 30 days, recent sign-ups (including people who never named a shop), and a page per shop for support. Read-only.
- **Device setup and install** at `/till/setup`: sign in, name the till and its branch, download the products, install the app and keep its data on the device. New shops land here after sign-up.
- **Tills** in Settings: every registered device with its last sync, sales still waiting on it or turned down, and a way to remove a lost one.
- **Receipts and scanning at the till.** Receipts print on 58mm or 80mm thermal printers straight from the till, offline too, with reprint. USB and Bluetooth scanners work as keyboards; phones read barcodes with the camera in Chrome. See [docs/hardware.md](docs/hardware.md).
- **Shifts and cash-up.** Cashiers start a shift with a float and end it by counting the cash; the Z-report shows takings by method and any shortage. Managers see every shift and can close one left open.
- **Refunds** of some or all items of a sale from the back office, within each person's refund limit, with stock put back.
- **Product import** from a spreadsheet saved as CSV, with sections and opening stock. Importing again updates prices.
- **Cashiers only sell.** Cashiers sign in straight to the till; other roles get their own dashboard.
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
pnpm dev:site                         # the public website, http://localhost:3001
pnpm test                             # unit and database tests (database tests use in-memory PGlite)
```

Without `DATABASE_URL` the app still builds and runs: the back office shows a setup page and the till runs in demo mode.

See [docs/database.md](docs/database.md) for the database role setup, and [docs/deploy-vercel.md](docs/deploy-vercel.md) to deploy on Vercel with its Postgres database.

## Layout

```
apps/web            Next.js app: back office, till, API routes, service worker
apps/site           Public website for tecler.co.ke, built to plain files. Its links go to the app
apps/hub            TECLER Hub for the shop PC (first test: can browser tills reach it over Wi-Fi)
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

- [Deploying for a pilot shop](docs/deploy.md)
- [Supported hardware](docs/hardware.md)
- [Architecture](docs/architecture.md)
- [Offline tills and sync](docs/offline-sync.md)
- [Shop hub: first test](docs/shop-hub.md)
- [Database and security](docs/database.md)
- [Deploying on Vercel](docs/deploy-vercel.md)
- [Deploying on your own server (VPS)](docs/deploy-vps.md)
- [Analytics and forecasting](docs/analytics.md)
- [Running a whole shop: coverage and gaps](docs/shop-management.md)
- [Conception documents](docs/conception/README.md)
- [Tax and market requirements](docs/research.md)
- [Brand](brand/README.md)

## Next steps

1. eTIMS sandbox: device initialisation, item registration, signing sales, QR receipts
2. M-Pesa Daraja STK push and payment confirmation
3. Direct printing to Android POS terminals' built-in printers (Capacitor wrapper) and barcode label printing
4. Events worker (pg-boss)
5. Stock takes, branch transfers, units and packs (see [docs/shop-management.md](docs/shop-management.md) for the full list)
