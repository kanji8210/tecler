"use client";
import { ErrorView } from "@/components/error-view";

export default function RootError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="flex min-h-dvh items-center p-6">
      <ErrorView error={error} reset={reset} />
    </main>
  );
}
