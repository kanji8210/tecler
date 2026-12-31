import type { ReactNode } from "react";
import { Wordmark } from "./wordmark";
import "../site.css";

const PAGES = [
  { href: "/how-it-works", label: "How it works" },
  { href: "/features", label: "Features" },
  { href: "/pricing", label: "Pricing" },
  { href: "/help", label: "Help" },
];

export function Top({ day = false }: { day?: boolean }) {
  return (
    <header className="top">
      <a href="/" aria-label="TECLER home" className="home"><Wordmark tone={day ? "day" : "night"} /></a>
      <nav aria-label="Main">
        {PAGES.map((p) => <a key={p.href} href={p.href} className="wide-only">{p.label}</a>)}
        <a href="/sign-in" className={day ? "btn btn-line-ink" : "btn btn-line"}>Sign in</a>
      </nav>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="wrap">
      <Wordmark tone="amber" />
      <span>Technology Enabled Commerce, Logistics &amp; Enterprise Resource</span>
      <nav aria-label="Footer">{[...PAGES, { href: "/tour", label: "Interactive tour" }].map((p) => <a key={p.href} href={p.href}>{p.label}</a>)}</nav>
    </footer>
  );
}

/** Closes every page: the line has become the ground. */
export function Finale({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="finale" data-line="finale">
      <div className="wrap">
        <h2>{title}</h2>
        <p>{children}</p>
        <div className="actions">
          <a className="btn btn-night" href="/sign-up">Create your shop</a>
          <a className="btn btn-line-ink" href="/till">Try the till</a>
        </div>
      </div>
      <Footer />
    </section>
  );
}

/** A page people read, in daylight. */
export function ReadingPage({ title, intro, children, end }: { title: string; intro: string; children: ReactNode; end: ReactNode }) {
  return (
    <div className="site day">
      <Top day />
      <main>
        <div className="wrap reading-head">
          <h1>{title}</h1>
          <p>{intro}</p>
        </div>
        {children}
        {end}
      </main>
    </div>
  );
}
