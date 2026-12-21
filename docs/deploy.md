# Deploying TECLER for a pilot shop

This puts TECLER online on Vercel with a Neon Postgres database, sets up one shop, and gets its tills selling. Allow about two hours, most of it entering the shop's details and products.

## What a pilot shop gets today

| Works | Notes |
| --- | --- |
| Selling at the till, online or offline | Sales are saved on the device first and sent when the internet is back. |
| Barcode scanning | USB or Bluetooth scanners, and the phone camera in Chrome on Android. See [hardware.md](hardware.md). |
| Printed receipts | 58mm or 80mm, from the till, offline too. Reprint the last receipt. Any sale can be reprinted from the back office. |
| Cash, M-Pesa, card and split payments | M-Pesa by code typed in works with no setup. The M-Pesa prompt and Pesapal need the shop's own Daraja or Pesapal keys. |
| Shifts and cash-up | Float at the start, cash count at the end, Z-report with shortages. Managers see every shift. |
| Refunds | Managers and supervisors refund items from the sale's page, within their refund limit. Stock goes back. |
| Stock | Product import from a spreadsheet, opening stock, deliveries (GRN), purchase orders, returns to suppliers, spoilage and write-offs, low-stock alerts, reorder suggestions. |
| Suppliers and customers | Supplier bills, payments and balances; customer invoices on credit, payments and statements (once pull requests 4 and 5 are merged). |
| A screen for each role | Cashiers land on the till and only sell. Owners, managers, supervisors, stock clerks and accountants each get their own dashboard. |

Not ready yet, so tell the shop before they start:

- **KRA eTIMS signing.** TECLER builds the eTIMS data but doesn't send it to KRA yet. Until it does, the shop keeps issuing KRA invoices the way it does now (its current eTIMS system or ETR).
- **The M-Pesa prompt (STK push)** is built against Safaricom's sandbox and needs the shop's own Daraja app approved for production before it takes real money. Typing the M-Pesa code works now.
- Stock takes, branch transfers, units and packs (carton to pieces), price lists and promotions. See [shop-management.md](shop-management.md).

## 1. Database (Neon)

1. Create a Neon project. Pick the region closest to Kenya that Neon offers.
2. Neon gives you an owner role and two connection strings: pooled and direct ("unpooled"). Keep both.
3. Create the app role, which row-level security applies to, by following [database.md](database.md): `create role tecler_app login password '…';`. Migrations grant it access to the tables they create.

## 2. App (Vercel)

1. In Vercel, **Add New Project** and import the `tecler` GitHub repository.
2. Set **Root Directory** to `apps/web`. Vercel finds Next.js and pnpm on its own.
3. Add these environment variables (Production):

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | Pooled connection string, signed in as `tecler_app` |
| `DATABASE_URL_UNPOOLED` | Direct connection string for the owner role. The build runs migrations with it. |
| `BETTER_AUTH_SECRET` | `openssl rand -base64 32` |
| `BETTER_AUTH_URL` | The address the shop will use, for example `https://app.tecler.co.ke` |
| `PUBLIC_APP_URL` | Same address. M-Pesa and Pesapal send payment confirmations there. |
| `TECLER_SECRETS_KEY` | `openssl rand -base64 32`. Encrypts each shop's M-Pesa, Pesapal and eTIMS keys. Never change it once keys are saved. |
| `CRON_SECRET` | `openssl rand -hex 32`. Protects the nightly forecast job. |
| `ETIMS_BASE_URL` | `https://etims-api-sbx.kra.go.ke/etims-api` (sandbox) |
| `MPESA_ENV` | `sandbox` until the shop's Daraja app is live, then `production` |

Leave `TECLER_PLAN_OVERRIDE` empty.

4. Deploy. The build runs the database migrations, then builds the app.
5. Add your domain under **Settings, Domains**, and make sure `BETTER_AUTH_URL` and `PUBLIC_APP_URL` use it. Redeploy after changing them.

Every push to `main` deploys again and runs any new migrations. Pull requests get preview deployments; point previews at a separate Neon branch so they never touch the shop's data.

## 3. Set up the shop

Do this with the shop owner, on a laptop.

1. Open the app and **Create your shop**. This makes the owner's account.
2. **Settings, Shop:** registered name, KRA PIN, VAT status, address, phone and a receipt footer ("Thank you, karibu tena"). These print on every receipt.
3. **Settings, Shop:** add each branch.
4. **Products, Import products:** download the sample sheet, fill it from the shop's price list (or export from their old system), save as CSV and import. Format the barcode column as text in Excel first.
5. **Settings, Users:** add each staff member with their role (cashier, supervisor, stock clerk, manager, accountant), branch and a password. Set refund and discount limits if the role defaults don't suit.
6. Optional: **Settings, Integrations** for M-Pesa (Daraja), Pesapal and SMS.

## 4. Set up each till

1. On the till device, open the app address in Chrome (or Edge) and sign in as the cashier. Cashiers go straight to the till.
2. Install it: Chrome's menu, **Install app** (or **Add to Home screen** on Android). It then opens full screen and works offline.
3. Open the gear icon on the till: choose 58mm or 80mm paper, tick **Print a receipt after every sale** if the shop wants one each time, and press **Test print**. Choose the receipt printer in the print window and set margins to none; Chrome remembers the choice.
4. Scan a product to check the scanner. With a phone, use the **Camera** button.
5. The cashier starts a shift with the float in the drawer, sells, and ends the shift by counting the cash. The Z-report prints on the receipt printer.

### Printing without the print window (counter PCs)

On a Windows or Linux PC used only as a till, start Chrome with `--kiosk-printing` so receipts go straight to the default printer:

```
chrome.exe --kiosk-printing --app=https://app.tecler.co.ke/till
```

Make the receipt printer the default printer in Windows first. Put that command in a desktop shortcut and in the Startup folder.

## 5. Before go-live

- Sell a few test items, refund one, and close a shift. Check the Z-report against the cash.
- Pull the internet cable, sell, plug it back in and see "0 to sync" return.
- Check prices, tax types and barcodes on the 20 best sellers.
- Agree who closes shifts and who can refund.
- Delete the test sales' effect on stock with a count correction, or start the pilot on a fresh database.
