# TECLER POS: product concept

10 December 2026 · Dennis

An offline-first, eTIMS-compliant POS for Kenyan dukas, mini-marts and supermarkets, built as one Progressive Web App for every device, billed monthly, with advanced analytics and merchant-owned payment gateways. The product name is **TECLER** (see the brand document).

## Customers and sales model

The product serves Kenyan dukas, mini-marts and supermarkets, billed monthly per shop, Kenya only.

| Segment | Typical setup | What they need most |
| --- | --- | --- |
| Duka | 1 owner-cashier, an Android phone, sometimes a Bluetooth printer | Fast selling by camera scan or tap, M-Pesa matching, credit book, eTIMS receipts without effort |
| Mini-mart | 1 to 3 tills, USB or Bluetooth scanners, receipt printers | Stock control, supplier purchases, cashier controls, daily cash-up |
| Supermarket | 3 to 20 tills, several branches, scales, cash drawers | Multi-branch stock, transfers, promotions, roles and approvals, deep analytics |

The builder is a solo developer, so version 1 should cover dukas and mini-marts well and grow into supermarkets.

## One PWA for all devices

Build one Progressive Web App as the whole product, and wrap that same code in a thin native shell (Capacitor) only for Android POS terminals and the Play Store. That keeps one codebase while covering the hardware a browser can't reach.

| Need | In a PWA | Fix |
| --- | --- | --- |
| Offline selling | Works everywhere: service worker caches the app, local database in the browser (IndexedDB or SQLite in WebAssembly) | Ask for persistent storage; sync as soon as a connection exists |
| USB or Bluetooth barcode scanner | Works everywhere: scanners act as a keyboard | None needed |
| Camera scanning | Works with a JavaScript/WebAssembly barcode library on any device with a camera | Use a library rather than relying on the browser's own barcode API |
| Receipt printer, cash drawer, scale | Works in Chrome and Edge on Android and desktop through Web Bluetooth, WebUSB and Web Serial. Not supported in Safari on iPhone or iPad ([MagicBell, Mar 2026](https://www.magicbell.com/blog/pwa-ios-limitations-safari-support-complete-guide)) | Network (LAN) printers via a small local print bridge; native shell for built-in terminal printers |
| Android POS terminals with built-in printers (e.g. Sunmi) | Built-in printer needs the maker's native SDK | Capacitor shell with a printer plugin, same web code inside |
| iPhone and iPad | Safari deletes a PWA's stored data if it isn't opened for 7 days, caps storage around 50 MB and has no install prompt ([MagicBell](https://www.magicbell.com/blog/pwa-ios-limitations-safari-support-complete-guide)) | Support iPhones for owners' dashboards and light selling; recommend Android for tills |
| Updates | Instant: every device gets the new version on reload | Version the local database so offline tills migrate safely |

Most Kenyan shopkeepers use Android phones, so a PWA covers most of the market from day one.

## Architecture

```
Shop device (PWA)                    TECLER cloud                    Outside
  Scanner/printer/scale                Sync API          <-->        Other devices
  Till screen                          eTIMS service     <-->        KRA eTIMS
  Local database                       Payments hub      <-->        M-Pesa, Pesapal, cards
  Sync queue  <------ online ------>   Analytics          -->        Owner, WhatsApp, accounting
```

The till never waits on the internet: every sale is saved locally first, then the sync queue sends sales, stock changes and invoices to the cloud. The cloud signs invoices with KRA, confirms payments through each merchant's own gateway keys, pushes live updates to the shop's other devices, and feeds analytics. A public API and webhooks let accounting tools and online stores connect.

Key design rules:

- **Offline-first data.** Each record gets a unique ID made on the device, so tills can create sales offline without clashing. Stock is stored as movements (sold, received, transferred, adjusted), which merge cleanly after a long offline period.
- **eTIMS outbox.** Invoices queue on the device and in the cloud; the gapless KRA invoice number is assigned when the invoice is signed, not when it is rung up.
- **Payment adapters.** One interface (charge, confirm, refund, reconcile) with an adapter per gateway, so adding a new provider doesn't touch the till.
- **Multi-tenant cloud.** One database with each shop's data separated by tenant, encrypted secrets per merchant.

## Features by release

Version 1 is what a duka or mini-mart needs to switch from a notebook; supermarket features follow.

| Area | Version 1 (dukas, mini-marts) | Version 2 (supermarkets) |
| --- | --- | --- |
| Selling | Scan or tap to sell, offline and online, held sales, discounts with PIN, returns as credit notes, receipts printed or sent by SMS/WhatsApp | Several tills per branch, scales and price-embedded barcodes, promotions and bundles, cash drawers |
| Tax | eTIMS (OSCU) invoices with QR, buyer PIN capture, item registration with KRA codes, VAT/TOT reports | Purchases and imports through eTIMS, full stock reporting to KRA |
| Payments | Cash, M-Pesa STK push and till confirmation, Pesapal; merchant adds their own keys; split payments | More gateways (Flutterwave, Airtel Money direct, card terminals), automatic daily settlement reconciliation |
| Stock | Products, barcodes, receiving from suppliers, adjustments, stock takes, low-stock alerts | Branch transfers, purchase orders, batch and expiry tracking, supplier price history |
| Customers | Credit book with balances and SMS reminders | Loyalty points, customer groups and price lists |
| Staff | Owner and cashier roles, shift open and close with cash-up | Custom roles, approvals, branch managers, audit trail viewer |
| Analytics | Daily sales, profit by product, best and dead stock, payment mix, WhatsApp daily summary | Demand forecasts and reorder suggestions, basket analysis, staff and branch comparison, questions answered in English or Swahili |
| Connections | CSV import and export | Public API and webhooks, QuickBooks/Xero/Zoho export, WooCommerce and Shopify sync |

## Plans and monthly pricing

Suggested starting prices sit at or below the market's KES 1,500 to 5,000 per till per month, so switching is an easy decision. Analytics is in every plan; the deeper tools grow with the plan.

| Plan | Who | Suggested price (KES/month) | Includes |
| --- | --- | --- | --- |
| Duka | 1 shop, 1 device | 999 | Selling, eTIMS, M-Pesa, stock, credit book, daily analytics and WhatsApp summary |
| Biashara | 1 branch, up to 3 tills | 2,500 | Everything in Duka, plus staff roles, shifts, supplier purchases, forecasts and reorder suggestions |
| Supermarket | Several branches and tills | 1,500 per till (from 3 tills) | Everything in Biashara, plus branch transfers, promotions, scales, API, accounting sync and AI questions |

Bill through M-Pesa (STK push each month) with a 14-day free trial. Charge extra for SMS bundles at cost plus margin.

## Tech stack

The stack originally suggested here (Vite, Fastify, Redis) was replaced by the Next.js plan in [04-build-plan-nextjs.md](04-build-plan-nextjs.md): Next.js, Postgres with Drizzle, Better Auth, Serwist, pg-boss, Capacitor for Android POS terminals.

## Decisions taken

- [x] Final name: **TECLER**. Still to do: check the Kenya trademark registry (KIPI) and the .co.ke domain.
- [x] eTIMS: TECLER becomes a KRA-approved third-party integrator itself; each shop registers under its own PIN.
- [x] Payments: merchants use their own accounts and gateway keys.
- [x] Prices and analytics per plan as above, to be confirmed with pilots.
- [x] Pilot: 2 to 3 dukas and a mini-mart.
