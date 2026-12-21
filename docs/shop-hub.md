# Shop hub: first test

The plan: tills keep running in the browser, and one PC in the shop runs the **TECLER Hub**. When the internet is down, tills on the shop's Wi-Fi send their sales to the hub and get stock and prices from it; the hub passes everything to the cloud when the internet is back.

Before building that, this test answers one question: **can a till running in the browser, from the TECLER website, talk to a program on the shop's PC?** Browsers protect the local network, so this isn't a given.

## What's in this test

- `apps/hub`: a small Node program for the shop PC. It answers on two ports:
  - `8780`, plain HTTP
  - `8743`, HTTPS with a certificate it makes for itself (or one you give it with `--cert` and `--key`)

  It keeps test sales in memory only, and recognises a sale sent twice (same id) as one sale, like the cloud does.
- `/till/hub-test`: a page on the till that tries three ways to reach the hub, sends a test sale and its retry, and times ten round trips.

| Way | How | Expected |
| --- | --- | --- |
| Local network permission | Plain HTTP, declared with `fetch(url, { targetAddressSpace: "local" })` | Chrome and Edge ask once to let the site reach devices on the local network. After Allow, it works with no certificate. |
| HTTPS with the hub's certificate | `https://<hub>:8743` | Fails until the certificate is trusted. For the test, open the hub page and accept the warning. Should then work in any browser, Safari included. |
| Plain HTTP | `http://<hub>:8780` with no declaration | Blocked as mixed content. Shown only as a baseline. |

## Running it

On the shop PC (Windows), in the `tecler` folder, with Node 22 and pnpm:

```powershell
git pull
pnpm install
node apps/hub/src/cli.mjs --name "Front PC"
```

It prints the PC's address, for example `192.168.1.20`. If Windows Firewall asks about Node.js, allow it on **private networks**. If the shop's Wi-Fi is set as a public network in Windows, switch it to private (Settings, Network, Wi-Fi, the network, Private) or the tills can't reach the PC.

On each till (phone, tablet, another PC), on the same Wi-Fi:

1. Open `https://<your TECLER address>/till/hub-test` (the live site or the pull request's preview, so the page is `https://`, like a real till).
2. Enter the hub's address and press **Run the test**. Allow the local network prompt if one appears.
3. If HTTPS fails, open the hub page link, accept the certificate warning, go back and run again.
4. Press **Copy results** and paste them in the project thread.

Worth testing on: an Android phone with Chrome, a Windows PC with Edge or Chrome, and an iPad or iPhone with Safari if any shop uses one. Try it also with the internet off on the router (the Wi-Fi stays up), since that's the case the hub is for.

## What the results decide

- **Local network permission works on Chrome and Edge**: the hub can use plain HTTP for Android and Windows tills, with one Allow prompt per till. No certificates to manage.
- **Only HTTPS works** (Safari, older Chrome): the real hub needs a certificate browsers trust without a warning. The usual way is a name per hub under a TECLER domain (for example `abc123.hub.tecler.co.ke`) pointing at the PC's local address, with a real certificate the hub fetches while online. That needs a domain we control and a DNS provider with an API.
- **Nothing works**: the hub would need the till to open from the hub itself, or a native app. Back to the drawing board.

## Not in this test

Real sync (stock and prices from the hub, sales from hub to cloud), finding the hub without typing its address (QR code), the hub as a proper Windows program that starts with the PC, and the conflict rules (stock going below zero while offline, invoice number series per device, price changes only at the hub). Those come once we know which way the tills can reach it.
