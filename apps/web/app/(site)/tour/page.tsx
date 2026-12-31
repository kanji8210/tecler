import type { Metadata, Viewport } from "next";
import { AmberLine } from "../_components/amber-line";
import { Finale, Top } from "../_components/frame";
import { Hero } from "../_components/hero";
import { Order } from "../_components/order";
import { Offline } from "../_components/offline";
import { Pay } from "../_components/pay";
import { Ready } from "../_components/ready";
import { Roles } from "../_components/roles";
import { ShopProvider } from "../_components/shop-provider";
import { visitorsOnly } from "../_lib/visitor";

const description =
  "Press through a sale on TECLER: scan, split a payment, lose the internet, reorder and see what each person in the shop sees.";

export const metadata: Metadata = {
  title: { absolute: "Try TECLER in your browser" },
  description,
  openGraph: { title: "Try TECLER in your browser", description, siteName: "TECLER", locale: "en_KE", type: "website" },
};

export const viewport: Viewport = { themeColor: "#061f26" };

/** Scenes a visitor can press: sell, take a payment, lose the internet, reorder. */
export default async function Tour() {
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
