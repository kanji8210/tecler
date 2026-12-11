/** Pesapal sends the customer here after paying. The till sees the result on its own. */
export default function Paid() {
  return (
    <main className="grid min-h-dvh place-items-center p-6 text-center">
      <div>
        <p className="font-display text-2xl font-bold">Payment sent</p>
        <p className="mt-2 text-sm text-muted">The till will confirm it in a moment. You can close this page.</p>
      </div>
    </main>
  );
}
