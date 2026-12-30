import type { Metadata, Viewport } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--inter" });
const grotesk = Space_Grotesk({ subsets: ["latin"], weight: ["500", "700"], variable: "--grotesk" });

const description =
  "The till for Kenyan shops that keeps selling when the internet drops. Take M-Pesa, cash and card, track stock and know what to reorder.";

export const metadata: Metadata = {
  metadataBase: new URL("https://tecler.co.ke"),
  title: "TECLER: the till for Kenyan shops",
  description,
  openGraph: { title: "TECLER: the till for Kenyan shops", description, siteName: "TECLER", locale: "en_KE", type: "website" },
};

export const viewport: Viewport = { themeColor: "#061f26" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${grotesk.variable}`}>
      <body>{children}</body>
    </html>
  );
}
