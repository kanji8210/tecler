import { AmberLine } from "@/components/amber-line";
import { Hero } from "@/components/hero";
import { Offline } from "@/components/offline";
import { Pay } from "@/components/pay";
import { ShopProvider } from "@/components/shop-provider";
import { Wordmark } from "@/components/wordmark";
import { links } from "@/lib/links";

export default function Home() {
  return (
    <ShopProvider>
      <div className="page">
        <AmberLine />
        <header className="top">
          <Wordmark />
          <nav aria-label="Main">
            <a href="#pay" className="wide-only">Payments</a>
            <a href="#offline" className="wide-only">Offline</a>
            <a href={links.signIn} className="btn btn-line">Sign in</a>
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
                <a className="btn btn-night" href={links.signUp}>Create your shop</a>
                <a className="btn btn-line-ink" href={links.till}>Try the till</a>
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
