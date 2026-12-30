import type { Metadata, Viewport } from "next";
import { AmberLine } from "./_components/amber-line";
import { Finale, Top } from "./_components/frame";
import { Hero } from "./_components/hero";
import { Order } from "./_components/order";
import { Offline } from "./_components/offline";
import { Pay } from "./_components/pay";
import { Ready } from "./_components/ready";
import { Roles } from "./_components/roles";
import { ShopProvider } from "./_components/shop-provider";
import { visitorsOnly } from "./_lib/visitor";

const description =
  "The till for Kenyan shops that keeps selling when the internet drops. Take M-Pesa, cash and card, track stock and know what to reorder.";

export const metadata: Metadata = {
  title: { absolute: "TECLER: the till for Kenyan shops" },
  description,
  openGraph: { title: "TECLER: the till for Kenyan shops", description, siteName: "TECLER", locale: "en_KE", type: "website" },
};

export const viewport: Viewport = { themeColor: "#061f26" };

export default async function Home() {
  await visitorsOnly();
  return (
    <ShopProvider>
      <div className="site">
        <AmberLine />
        <Top />
        <main>
          <Hero />
          <Pay />
          <Offline />
          <Order />
          <Roles />
          <Ready />
          <Finale title="Open your shop on TECLER.">Sign up, add your products and set up your first till on the phone, tablet or computer you already have.</Finale>
        </main>
      </div>
    </ShopProvider>
  );
}
