#!/usr/bin/env node
// Start the TECLER Hub test build:  node apps/hub/src/cli.mjs
// Options: --name "Front PC"  --http 8780  --https 8743  --cert cert.pem --key key.pem

import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { lanAddresses, startHub } from "./hub.mjs";

const { values } = parseArgs({
  options: {
    name: { type: "string" },
    http: { type: "string", default: "8780" },
    https: { type: "string", default: "8743" },
    cert: { type: "string" },
    key: { type: "string" },
  },
});

const hub = await startHub({
  name: values.name,
  httpPort: Number(values.http),
  httpsPort: Number(values.https),
  cert: values.cert ? readFileSync(values.cert, "utf8") : undefined,
  key: values.key ? readFileSync(values.key, "utf8") : undefined,
});

const addresses = lanAddresses();
console.log(`\nTECLER Hub "${hub.name}" is running.\n`);
if (addresses.length === 0) console.log("  No Wi-Fi or network address found. Is this PC connected to the shop's network?");
for (const ip of addresses) {
  console.log(`  On a till, open the hub test and enter:  ${ip}`);
  console.log(`    https://${ip}:${hub.ports.https}   (HTTPS${hub.selfSigned ? ", self-signed certificate" : ""})`);
  console.log(`    http://${ip}:${hub.ports.http}    (plain HTTP, expected to be blocked by the browser)\n`);
}
console.log("If Windows asks whether to allow Node.js on private networks, choose Allow.");
console.log("Press Ctrl+C to stop.\n");

const stop = () => hub.close().then(() => process.exit(0));
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
