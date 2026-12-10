import Link from "next/link";
import { Wordmark } from "@/components/wordmark";

export default function Disabled() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
      <Wordmark size={32} />
      <h1 className="font-display text-2xl font-bold">Your account is switched off</h1>
      <p className="text-muted">The shop owner has deactivated your access. Ask them to switch it back on.</p>
      <Link href="/sign-in" className="text-teal underline">Sign in as someone else</Link>
    </main>
  );
}
