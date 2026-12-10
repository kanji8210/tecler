<p align="center"><img src="brand/tecler-wordmark-light.svg" alt="TECLER" width="300"></p>

# TECLER

**Technology Enabled Commerce, Logistics & Enterprise Resource.** An offline-first, KRA eTIMS-compliant POS and business operating system for Kenyan dukas, mini-marts and supermarkets.

> Every Sale. Every Product. Every Branch.

## Status

Early scaffold. What works today:

- PWA till that installs on any device, runs offline and queues sales locally
- Sync endpoint that accepts queued sales
- Shared tax engine for eTIMS tax types A to E, with tests
- eTIMS OSCU payload builder (sandbox only, not yet certified)
- Payment adapter interface with an M-Pesa stub

## Getting started

Needs Node 22+ and pnpm.

```bash
pnpm install
pnpm test          # tax engine tests
pnpm dev:api       # API on http://localhost:4000
pnpm dev:web       # PWA on http://localhost:5173
```

Copy `.env.example` to `.env` for local settings.

## Docs

- [Architecture](docs/architecture.md)
- [Tax and market requirements](docs/research.md)
- [Brand](brand/README.md)

## Next steps

1. Postgres schema for tenants, products, stock movements and sales
2. eTIMS sandbox: device initialisation, item registration, signing sales, QR receipts
3. M-Pesa Daraja STK push and till confirmation
4. Barcode scanning (camera and USB) and receipt printing (Bluetooth, USB, network)
5. Owner dashboard with daily sales, profit and stock alerts
