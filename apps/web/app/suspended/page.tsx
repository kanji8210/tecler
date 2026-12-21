import Link from "next/link";
import type { Metadata } from "next";
import { Wordmark } from "@/components/wordmark";

export const metadata: Metadata = { title: "Shop paused" };

export default function Suspended() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
      <Wordmark size={32} />
      <h1 className="font-display text-2xl font-bold">This shop is paused</h1>
      <p className="text-muted">
        TECLER has paused this shop for now, so the back office and tills can&apos;t be used. Nothing has been deleted. Sales
        already saved on a till stay there and are sent once the shop is back on.
      </p>
      <p className="text-muted">If you own the shop, reply to any email from TECLER or contact TECLER support to sort it out.</p>
      <Link href="/sign-in" className="text-teal underline">Sign in as someone else</Link>
    </main>
  );
}
