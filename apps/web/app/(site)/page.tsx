import type { Metadata, Viewport } from "next";
import { redirect } from "next/navigation";
import { AmberLine } from "./_components/amber-line";
import { Hero } from "./_components/hero";
import { Offline } from "./_components/offline";
import { Pay } from "./_components/pay";
import { ShopProvider } from "./_components/shop-provider";
import { Wordmark } from "./_components/wordmark";
import { isSignedIn } from "@/lib/session";
import "./site.css";

const description =
  "The till for Kenyan shops that keeps selling when the internet drops. Take M-Pesa, cash and card, track stock and know what to reorder.";

export const metadata: Metadata = {
  title: { absolute: "TECLER: the till for Kenyan shops" },
  description,
  openGraph: { title: "TECLER: the till for Kenyan shops", description, siteName: "TECLER", locale: "en_KE", type: "website" },
};

export const viewport: Viewport = { themeColor: "#061f26" };

/** The website is for visitors. Anyone signed in goes to TECLER, which sends each person to their own first page. */
export default async function Home() {
  if (await isSignedIn()) redirect("/app");
  return (
    <ShopProvider>
      <div className="site">
        <AmberLine />
        <header className="top">
          <Wordmark />
          <nav aria-label="Main">
            <a href="#pay" className="wide-only">Payments</a>
            <a href="#offline" className="wide-only">Offline</a>
            <a href="/sign-in" className="btn btn-line">Sign in</a>
          </nav>
        </header>
        <main>
          <Hero />
          <Pay />
          <Offline />
          <section className="finale" data-line="finale">
            <div className="wrap">
              <h2>Open your shop on TECLER.</h2>
              <p>Sign up, add your products and set up your first till on the phone, tablet or computer you already have.</p>
              <div className="actions">
                <a className="btn btn-night" href="/sign-up">Create your shop</a>
                <a className="btn btn-line-ink" href="/till">Try the till</a>
              </div>
              <p className="honest">KRA eTIMS signing is still being built. Until it is switched on, TECLER keeps each sale and marks it as waiting for KRA.</p>
            </div>
            <footer className="wrap">
              <Wordmark ink />
              <span>Technology Enabled Commerce, Logistics &amp; Enterprise Resource</span>
              <span>Made for Kenyan shops</span>
            </footer>
          </section>
        </main>
      </div>
    </ShopProvider>
  );
}
