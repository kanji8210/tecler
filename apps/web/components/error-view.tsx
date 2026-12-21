"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

/**
 * What people see when a page fails, instead of Next's bare "Application error".
 * Says whether it's their connection or the server, and shows the error's
 * reference so support can find it in the Vercel logs.
 */
export function ErrorView({ error, reset, home = "/" }: { error: Error & { digest?: string }; reset: () => void; home?: string }) {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    setOffline(!navigator.onLine);
    console.error(error);
  }, [error]);

  return (
    <div role="alert" className="mx-auto flex max-w-lg flex-col gap-4 rounded-2xl border border-line bg-white p-6">
      <h1 className="font-display text-2xl font-bold">{offline ? "You're offline" : "Something went wrong on our side"}</h1>
      <p className="text-muted">
        {offline
          ? "This page needs the internet. Connect and try again. The till keeps selling offline."
          : "This page couldn't load. It isn't something you did. Try again; if it keeps happening, tell TECLER support and give them the reference below."}
      </p>
      {error.digest && !offline && (
        <p className="text-sm">
          Reference: <code className="rounded bg-mist px-1.5 py-0.5">{error.digest}</code>
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button onClick={reset}>Try again</Button>
        <Button variant="outline" asChild><Link href={home}>Go back</Link></Button>
      </div>
    </div>
  );
}
