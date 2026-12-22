import { unstable_rethrow } from "next/navigation";

/**
 * Wraps a server action so a dropped connection or a server crash comes back as an error the form
 * can show, instead of replacing the page and losing what was typed.
 */
export function reportFailedCall<S extends { error?: string }>(action: (state: S, form: FormData) => Promise<S>) {
  return async (state: S, form: FormData): Promise<S> => {
    try {
      return await action(state, form);
    } catch (e) {
      unstable_rethrow(e); // redirects, such as to sign in
      return { error: explainFailedCall(e) } as S;
    }
  };
}

function explainFailedCall(e: unknown): string {
  const digest = (e as { digest?: unknown } | null)?.digest;
  if (typeof digest === "string") {
    return `The server had a problem. Nothing is wrong with what you typed. Try again in a minute; if it keeps happening, tell TECLER support and give them reference ${digest}.`;
  }
  return navigator.onLine
    ? "Couldn't reach TECLER. Check your internet connection, then check the product list before you try again, in case it was saved."
    : "You're offline, so this wasn't saved. Connect to the internet and try again.";
}
