"use client";

/** Last resort, when even the root layout fails. Plain HTML: the app's styles may not have loaded. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", color: "#13262b", background: "#f5f7f6", margin: 0 }}>
        <main role="alert" style={{ maxWidth: "32rem", margin: "15vh auto", padding: "1.5rem", background: "#fff", border: "1px solid #d5dedb", borderRadius: "1rem" }}>
          <h1 style={{ marginTop: 0 }}>Something went wrong on our side</h1>
          <p>TECLER couldn&apos;t load. It isn&apos;t something you did. Try again; if it keeps happening, tell TECLER support.</p>
          {error.digest && <p>Reference: <code>{error.digest}</code></p>}
          <button type="button" onClick={reset} style={{ padding: "0.6rem 1rem", borderRadius: "0.5rem", border: 0, background: "#0e5a6b", color: "#fff", fontWeight: 600 }}>
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
