import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Wordmark } from "@/components/wordmark";

const points = [
  ["KRA eTIMS built in", "Every sale signed and printed with a QR code."],
  ["Works offline", "Keep selling when the internet drops. It syncs later."],
  ["M-Pesa and more", "Connect your own M-Pesa, Pesapal or card gateway."],
  ["Know your shop", "Sales, profit and stock alerts on your phone."],
];

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col gap-12 px-6 py-10">
      <header className="flex items-center justify-between">
        <Wordmark size={28} />
        <nav className="flex gap-2">
          <Button variant="ghost" asChild><Link href="/sign-in">Sign in</Link></Button>
          <Button asChild><Link href="/sign-up">Start free trial</Link></Button>
        </nav>
      </header>
      <section className="flex flex-col gap-5">
        <p className="text-sm font-semibold tracking-widest text-muted">BUSINESS OPERATING SYSTEM FOR KENYAN RETAIL</p>
        <h1 className="font-display text-4xl font-bold leading-tight sm:text-6xl">Every Sale. Every Product. Every Branch.</h1>
        <p className="max-w-2xl text-lg text-muted">
          TECLER is the POS for dukas, mini-marts and supermarkets: tax-compliant, offline-ready and simple enough for any cashier.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button size="lg" asChild><Link href="/sign-up">Create your shop</Link></Button>
          <Button size="lg" variant="outline" asChild><Link href="/till">Try the till</Link></Button>
        </div>
      </section>
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {points.map(([t, d]) => (
          <div key={t} className="rounded-2xl border border-line bg-white p-5">
            <h2 className="font-display text-lg font-bold">{t}</h2>
            <p className="mt-1 text-sm text-muted">{d}</p>
          </div>
        ))}
      </section>
    </main>
  );
}
