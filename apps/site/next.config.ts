import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Plain files in out/, so any static host can serve the website without a server.
  output: "export",
  transpilePackages: ["@tecler/core"],
};

export default nextConfig;
