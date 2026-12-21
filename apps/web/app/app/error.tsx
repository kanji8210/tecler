"use client";
import { ErrorView } from "@/components/error-view";

/** Keeps the back office sidebar when one page fails. */
export default function BackOfficeError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorView error={error} reset={reset} home="/app" />;
}
