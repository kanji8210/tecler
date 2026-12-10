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

## Repo layout

| Path | What |
| --- | --- |
| `apps/web` | The PWA till and back office (React, Vite, Workbox, Dexie) |
| `apps/api` | Cloud API (Fastify, later Postgres and a job queue) |
| `packages/core` | Shared types and tax calculations, with tests |
| `packages/etims` | KRA eTIMS OSCU client and payload mapping |
| `packages/payments` | Gateway adapter interface and M-Pesa stub |
| `brand` | Wordmark files and brand colours |
