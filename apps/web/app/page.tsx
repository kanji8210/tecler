import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Wordmark } from "@/components/wordmark";
import {
  BarChart3,
  Boxes,
  BriefcaseBusiness,
  ShoppingCart,
  Truck,
  Users,
  type LucideIcon,
} from "lucide-react";

const modules: Array<{
  title: string;
  description: string;
  icon: LucideIcon;
  color: string;
}> = [
  {
    title: "Point of Sale",
    description: "Fast, offline-ready checkout for every counter.",
    icon: ShoppingCart,
    color: "bg-amber text-ink",
  },
  {
    title: "Stock management",
    description: "Track products, quantities and locations in real time.",
    icon: Boxes,
    color: "bg-teal text-white",
  },
  {
    title: "Operations",
    description: "Give managers a clear view of teams and daily work.",
    icon: BriefcaseBusiness,
    color: "bg-[#7c5cc4] text-white",
  },
  {
    title: "Procurement",
    description: "Plan purchasing, suppliers and incoming stock.",
    icon: Truck,
    color: "bg-[#3f7f78] text-white",
  },
  {
    title: "Analytics",
    description: "Turn sales and performance data into decisions.",
    icon: BarChart3,
    color: "bg-[#d96b5f] text-white",
  },
  {
    title: "Customers",
    description: "Keep customer relationships and sales history connected.",
    icon: Users,
    color: "bg-[#5078a8] text-white",
  },
];

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-6xl flex-col gap-12 px-6 py-10">
      <header className="flex items-center justify-between">
        <Wordmark size={28} />
        <nav className="flex gap-2">
          <Button variant="ghost" asChild><Link href="/sign-in">Sign in</Link></Button>
          <Button asChild><Link href="/sign-up">Start free trial</Link></Button>
        </nav>
      </header>
      <section className="flex max-w-4xl flex-col gap-5">
        <p className="text-sm font-semibold tracking-wide text-muted">
          Technology-enabled commerce and logistics enterprise resource
        </p>
        <h1 className="font-display text-4xl font-bold leading-tight sm:text-6xl">
          Technology-enabled commerce and logistics enterprise platform.
        </h1>
        <p className="max-w-2xl text-lg text-muted">
          Connected tools for selling, stock, procurement and operations, built for the realities of Kenyan commerce.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button size="lg" asChild><Link href="/sign-up">Create your shop</Link></Button>
          <Button size="lg" variant="outline" asChild><Link href="/till">Try the till</Link></Button>
        </div>
      </section>
      <section className="flex flex-col gap-5">
        <div>
          <p className="text-sm font-semibold tracking-widest text-muted">THE PLATFORM</p>
          <h2 className="mt-1 font-display text-2xl font-bold sm:text-3xl">One place to run your business</h2>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {modules.map(({ title, description, icon: Icon, color }) => (
            <article
              key={title}
              className="group flex min-h-44 gap-4 rounded-2xl border border-line bg-white p-5 transition-transform hover:-translate-y-1"
            >
              <div className={`flex size-12 shrink-0 items-center justify-center rounded-xl ${color}`}>
                <Icon aria-hidden="true" className="size-6" strokeWidth={1.8} />
              </div>
              <div>
                <h3 className="font-display text-lg font-bold">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{description}</p>
              </div>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
