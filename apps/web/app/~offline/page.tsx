import { Wordmark } from "@/components/wordmark";

export default function Offline() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
      <Wordmark size={32} />
      <h1 className="font-display text-2xl font-bold">You're offline</h1>
      <p className="text-muted">This page needs the internet. The till keeps working offline and syncs when you're back.</p>
      <a href="/till" className="font-semibold text-teal underline">Open the till</a>
    </main>
  );
}
