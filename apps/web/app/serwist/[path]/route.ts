import { spawnSync } from "node:child_process";
import { createSerwistRoute } from "@serwist/turbopack";

const revision = spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf-8" }).stdout?.trim() || crypto.randomUUID();

export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } = createSerwistRoute({
  // The till must open with no internet, so precache it alongside the offline page.
  additionalPrecacheEntries: [
    { url: "/~offline", revision },
    { url: "/till", revision },
    { url: "/till/setup", revision },
  ],
  swSrc: "app/sw.ts",
  useNativeEsbuild: true,
});
