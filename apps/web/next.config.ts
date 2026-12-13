import type { NextConfig } from "next";
import { withSerwist } from "@serwist/turbopack";

const nextConfig: NextConfig = {
  // Workspace packages ship TypeScript source; Next compiles them.
  transpilePackages: [
    "@tecler/core",
    "@tecler/db",
    "@tecler/etims",
    "@tecler/payments",
    "@tecler/platform",
    "@tecler/module-pos",
    "@tecler/module-inventory",
    "@tecler/module-settings",
    "@tecler/module-analytics",
    "@tecler/module-procurement",
    "@tecler/module-crm",
  ],
  serverExternalPackages: ["postgres"],
};

export default withSerwist(nextConfig);
