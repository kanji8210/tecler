# Offline tills and sync

Every till keeps its own database on the device and sells from it, with or without internet. Sales go up to the shop's cloud database when there is a connection; products, prices and stock come down. Nothing a cashier does waits for the network.

## From sign-up to an offline till

1. **Create an account and a shop** at `/sign-up`. Onboarding ends on the device setup page.
2. **Set up the device** at `/till/setup` (also linked from the dashboard checklist, the Tills page and the till's banner). Do this once on each phone, tablet or computer:
   - sign in (staff use the account the owner made for them)
   - name the till and pick its branch; this registers the device with the shop
   - the shop's products, prices and stock download into the device's database
   - install the app (Chrome and Edge show an Install button; on iPhone and iPad: Share, then Add to Home Screen)
   - ask the browser to keep the till's data (`navigator.storage.persist()`), so unsent sales are never cleared to free space
3. **Sell.** The till opens from the home screen with no internet. The service worker precaches `/till` and `/till/setup`.

## What's on the device

`apps/web/lib/till-db.ts`, an IndexedDB database (`tecler-till`, through Dexie):

| Table | Holds |
| --- | --- |
| `products` | The catalogue for the till's branch, with stock on hand |
| `sales` | Every sale made on the device, with `synced`: 0 waiting, 1 sent, 2 turned down (with the reason) |
| `meta` | Device id, shop and branch, sign-in state, catalogue version, receipt header, payment options, printer settings, last sync |

Each sale gets a UUID on the device and records the shop it was sold in, so a sale is never pushed to a different shop after a sign-in change.

## The sync engine

`apps/web/lib/sync.ts` runs in the page and in the service worker.

- **Push.** Waiting sales go to `POST /api/sync/push` oldest first, 100 per request. The server records each sale in its own transaction and is idempotent by sale id, so a retry after a dropped connection never makes a duplicate. A sale leaves the queue only when the server says it has it. A sale the server turns down (for example, a branch the cashier no longer works in) is kept with the reason until someone retries it from the till's sync panel.
- **Pull.** `GET /api/sync/catalog?device=…&version=…` returns stock on hand and settings every time, and the product list only when it changed (a hash of the products). Frequent syncs stay small on mobile data.
- **When.** On start; when the internet comes back; when the till comes to the front; straight after each sale; then every 30 seconds for waiting sales and every 2 minutes for prices and stock. Failures back off from 5 seconds to 5 minutes.
- **Closed till.** After each sale the till registers a Background Sync. On Chrome (Android, Windows, Mac) the browser wakes the service worker when the device is back online and it sends the sales even if the till was closed. Safari and Firefox don't support this; there the till sends them the next time it's opened.
- **One at a time.** A Web Lock (`tecler-sync`) keeps two tabs and the service worker from syncing at once, and a BroadcastChannel keeps every tab's pending count the same.
- **No surprise reloads.** The service worker provider doesn't reload the page when the internet comes back, so a sale being rung up isn't lost.

## Sign-in and lost devices

- Sessions last 30 days and renew on each sync (at most daily), so a till in daily use stays signed in.
- If a till's sign-in expires while offline it keeps selling from its own data. The banner asks the cashier to sign in again; the waiting sales go up right after.
- Signing out with unsent sales asks first. The sales stay on the device and go up the next time someone from that shop signs in on it.

## Devices in the back office

`core.devices` (migrations 0021 and 0022, shop-isolated like every other table) records each registered till: name, branch, platform, whether it runs as an installed app, who last used it, when it last synced, and how many sales it holds or had turned down. Every push and pull updates it.

Settings, **Tills** (`/app/settings/devices`, managers and owners) lists them with a status:

| Status | Meaning |
| --- | --- |
| Up to date | Synced recently, nothing stuck |
| Sales waiting | Sales have been on the device for over 30 minutes, usually because it's offline |
| Not seen for a day | No check-in for 24 hours |
| Sales turned down | The server refused some of its sales; open the till's sync panel to see why |
| Never synced | Registered but never checked in |
| Removed | Revoked by the owner |

**Remove** a lost or stolen device: it can no longer push sales, download prices or re-register itself. **Allow again** restores it, and any sales still on it go up.

Tills set up before device registration existed are registered automatically on their first push, named "Till" plus the start of their id.

## Not covered yet

- Switching cashiers on one device while offline (till PINs checked on the device). Today a device's sales are recorded under the signed-in account.
- Opening and closing shifts offline. The till sells without a shift when it starts offline and offers "Start shift" once it's back online.
- Other offline actions (stock counts, receiving goods, new customers). The same queue can carry them.
- A Capacitor build for Play Store and POS terminals with built-in printers, which would add a native background sync.
