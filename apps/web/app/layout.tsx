import type { Metadata, Viewport } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import { SerwistProvider } from "@serwist/turbopack/react";
import type { ReactNode } from "react";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const grotesk = Space_Grotesk({ subsets: ["latin"], weight: ["500", "700"], variable: "--font-space-grotesk" });

export const metadata: Metadata = {
  applicationName: "TECLER",
  title: { default: "TECLER", template: "%s · TECLER" },
  description: "Offline-first, KRA eTIMS-compliant POS and business operating system for Kenyan retailers.",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "TECLER" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = { themeColor: "#0B3B47" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${grotesk.variable}`}>
      <body className="min-h-dvh font-sans antialiased">
        {/* No reload when the internet comes back: it would wipe a sale the cashier is ringing up. The till syncs on its own. */}
        <SerwistProvider swUrl="/serwist/sw.js" reloadOnOnline={false}>{children}</SerwistProvider>
      </body>
    </html>
  );
}
