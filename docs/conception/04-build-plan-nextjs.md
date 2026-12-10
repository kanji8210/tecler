# TECLER: Next.js stack and build plan

10 December 2026 · Dennis

Build TECLER as a Next.js monorepo of independent modules on one PostgreSQL database, assembled almost entirely from free, permissively licensed (MIT or Apache) parts: shadcn/ui and Tremor for screens, Drizzle for the database, Better Auth for multi-shop logins, PowerSync for offline sync, and Serwist for the PWA. No existing open-source POS is worth forking whole; FinOpenPOS (MIT, Next.js 16, Drizzle) is the best one to borrow patterns from.

## Open-source POS projects to learn from

None of these is a ready base for a Kenyan, offline-first, multi-tenant SaaS, but each solves one part well. Only FinOpenPOS was reviewed in full; the others were seen in search results, so check their licences before copying code.

| Project | Stack | Licence | What to borrow |
| --- | --- | --- | --- |
| [FinOpenPOS](https://github.com/JoaoHenriqueBarbosa/FinOpenPOS) | Next.js 16, React 19, Drizzle, tRPC, Better Auth, Turborepo, PGLite | MIT | Monorepo layout and a standalone tax package (`packages/fiscal`) with 754 tests: the same pattern our eTIMS package should follow |
| [multi-tenant-pos-saas](https://github.com/ZineddineBk09/multi-tenant-pos-saas) | Next.js Multi-Zones, Fastify, PostgreSQL row-level security, Turborepo | Not checked | Per-tenant data isolation with Postgres RLS |
| [ohmypos](https://github.com/yerikhowilliamt/ohmypos) | NestJS + Next.js monorepo | Not checked | Stock ledger integrity and branch-scoped roles |
| [Vertex-POS](https://github.com/shreyanshjain1/Vertex-POS) | Next.js, Prisma, PostgreSQL | Not checked | Screens for checkout, suppliers, purchases, receipts and activity logs |

Avoid building on AGPL code: offering a modified AGPL app as a SaaS obliges us to publish our source. Avoid GPL code (such as ERPNext) in anything we ship to devices, like the Android app.

## Free building blocks

Every pick below is MIT or Apache 2.0, so we can use it in a paid, closed-source product.

| Need | Pick | Licence | Why |
| --- | --- | --- | --- |
| App framework | Next.js (App Router) in a Turborepo monorepo | MIT | One codebase for till, back office and API routes |
| UI components | shadcn/ui on Radix UI, Tailwind CSS | MIT | Copy-in components we own and can restyle to TECLER teal and amber |
| Dashboards and charts | [Tremor](https://vercel.com/blog/vercel-acquires-tremor) (incl. Blocks) on Recharts | MIT, free since Jan 2025 | Ready KPI cards, charts and report layouts for the analytics module |
| Data tables | TanStack Table | MIT | Product lists, stock, reports with sorting and filters |
| Forms and validation | React Hook Form + Zod | MIT | Same Zod schemas on client, server and sync |
| Database access | Drizzle ORM + drizzle-kit migrations | Apache 2.0 | Typed SQL close to Postgres, schema per module |
| Logins, shops and roles | Better Auth with its organization plugin | MIT | Each shop is an organization; owner, manager and cashier roles |
| Offline sync | [PowerSync](https://powersync.com/open-source) (self-hosted Open Edition + web SDK) | Apache 2.0 (verify edition terms) | Local SQLite on the device, Postgres in the cloud, built-in upload queue for offline sales |
| PWA and service worker | Serwist (successor to next-pwa) | MIT | Offline caching and install for Next.js |
| Barcode scanning by camera | [barcode-detector](https://npmjs.com/package/barcode-detector) (ZXing in WebAssembly) | MIT | EAN-13 and QR on any phone camera |
| Receipt printing | [@point-of-sale/receipt-printer-encoder](https://unpkg.com/@point-of-sale/receipt-printer-encoder@3.0.3/README.md) + WebUSB, WebSerial and WebBluetooth printer libraries | MIT | ESC/POS and Star printers straight from the browser |
| Background jobs | pg-boss (job queue inside Postgres) | MIT | eTIMS signing, M-Pesa callbacks and SMS without running Redis |
| Translations | next-intl | MIT | English and Swahili |
| Native shell | Capacitor | MIT | Android POS terminals with built-in printers, Play Store |

**Write ourselves:** the eTIMS client and the M-Pesa Daraja client. Community M-Pesa packages on npm are small and unvetted, and the Daraja API is only a handful of calls, so owning them is safer for a payments product.

## Modular architecture

```
apps/web (till + back office + API)
   └── module registry (plans, permissions, menus)
         ├── modules/pos        ├── modules/inventory   ├── later: procurement, crm, analytics, accounting
packages: platform · db · core (tax) · etims · payments
PostgreSQL: one database, a schema per module, row-level security per shop
```

Each business module is a package in the monorepo with the same five parts, so modules can be built, sold and switched on independently:

1. **Manifest:** name, plan it belongs to, permissions it adds, menu entries.
2. **Database schema:** its own Postgres schema (for example `inventory.*`) and Drizzle migrations.
3. **Server API:** route handlers or tRPC routers that check the shop's plan and the user's role.
4. **Screens:** pages and components mounted into the till and back office through the registry.
5. **Events:** what it publishes (such as `sale.completed`) and listens to, so modules never call each other's tables directly.

## PostgreSQL design

One PostgreSQL database carries everything; modules are separated by schema, shops by row-level security.

- **Multi-tenant by row:** every table has `org_id` (the shop's company) and, where it matters, `branch_id`. Row-level security policies make a query see only the current shop's rows, even if application code forgets a filter.
- **Schema per module:** `core`, `pos`, `inventory`, `procurement`, `crm`, `analytics`. A module may read another module only through views or events, never by writing its tables.
- **Stock as a ledger:** `inventory.stock_movements` (sale, receipt, transfer, return, adjustment, stock take) is append-only; current stock is a sum or a maintained balance. This survives offline merges and matches KRA's stock-tracking notice.
- **Money as numeric(14,2)** in KES, never floating point.
- **Gapless eTIMS invoice numbers** per branch from a counter row locked at signing time, never a sequence (sequences leave gaps).
- **Outbox and jobs in Postgres:** an `events` table written in the same transaction as the sale, processed by pg-boss workers for eTIMS signing, M-Pesa callbacks and webhooks.
- **Sync:** PowerSync replicates each device's slice (its branch's products, prices, customers) to local SQLite and uploads offline sales through our API, which validates stock and flags oversells.
- **Analytics:** materialized views refreshed by jobs (daily sales, margin by product, slow stock); move to a column store only when data outgrows Postgres.
- **Search:** `pg_trgm` for fast product search by name or barcode.
- **Hosting:** a managed Postgres (such as Neon, Supabase or a cloud provider's) with daily backups and point-in-time recovery.

## Build plan

Each phase ends with something a real shop could use, so pilots can start after phase 3.

1. **Foundation.** *(Done 10 Dec 2026.)* Next.js + Turborepo, Tailwind with TECLER colours, Drizzle and Postgres, Better Auth with shops and roles, the module registry, and row-level security.
2. **Products and stock.** Inventory module: products, barcodes, KRA item codes and tax types, stock ledger, receiving and stock takes.
3. **Selling offline.** POS module: till screen, camera and USB scanning, cash and M-Pesa (Daraja STK push), receipts printed via ESC/POS, offline queue, Serwist PWA.
4. **eTIMS.** KRA sandbox: device initialisation, item registration, signing sales and credit notes, QR on receipts, stock movements. Apply for third-party integrator approval.
5. **Customers, credit and procurement.** Credit book with SMS reminders, suppliers, purchase orders, supplier eTIMS invoices.
6. **Analytics and owner view.** Tremor dashboards, daily WhatsApp summary, reorder suggestions.
7. **Billing and launch.** Plans and monthly M-Pesa billing, onboarding, Capacitor build for Android POS terminals, ODPC registration.

Later modules (Accounting, HR, eCommerce) plug into the same registry without touching the core.

## Sources

- [FinOpenPOS on GitHub](https://github.com/JoaoHenriqueBarbosa/FinOpenPOS)
- [Vercel acquires Tremor (Jan 2025): all products free and MIT](https://vercel.com/blog/vercel-acquires-tremor)
- [PowerSync open source and licences](https://powersync.com/open-source)
- [ElectricSQL vs PowerSync vs Triplit, Oct 2026](https://www.pistack.xyz/posts/2026-10-21-local-first-sync-engines-electricsql-powersync-triplit/) (lists PowerSync's service as FSL; PowerSync's own page lists Apache 2.0, so confirm before shipping)
- [barcode-detector on npm](https://npmjs.com/package/barcode-detector)
- [ReceiptPrinterEncoder README](https://unpkg.com/@point-of-sale/receipt-printer-encoder@3.0.3/README.md)
- [Better Auth organization plugin](https://better-auth.com/docs/plugins/organization.md)
