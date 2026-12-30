import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "TECLER POS",
    short_name: "TECLER",
    description: "The till for Kenyan shops. It keeps selling when the internet drops.",
    start_url: "/till",
    display: "standalone",
    background_color: "#F5F7F6",
    theme_color: "#0B3B47",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
