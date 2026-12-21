"use client";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import { explainAuthError, safeAuth } from "@/lib/auth-errors";

export default function ForgotPassword() {
  const [sentTo, setSentTo] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email")).trim();
    setBusy(true);
    setError("");
    const { error } = await safeAuth(authClient.requestPasswordReset({ email, redirectTo: "/reset-password" }));
    setBusy(false);
    if (error) return setError(explainAuthError(error, "Could not send the email. Try again in a minute."));
    // Same answer whether or not the email has an account, so nobody can use this page to check.
    setSentTo(email);
  }

  if (sentTo) {
    return (
      <Card>
        <h1 className="font-display text-2xl font-bold">Check your email</h1>
        <p className="mt-2 text-muted">
          If {sentTo} has a TECLER account, a link to choose a new password is on its way. It works for one hour. Check spam if it doesn&apos;t arrive in a few minutes.
        </p>
        <p className="mt-6 text-sm text-muted"><Link href="/sign-in" className="font-semibold text-teal underline">Back to sign in</Link></p>
      </Card>
    );
  }

  return (
    <Card>
      <h1 className="font-display text-2xl font-bold">Forgot your password?</h1>
      <p className="mt-1 text-sm text-muted">Enter the email you sign in with and we&apos;ll send you a link to choose a new one.</p>
      <form onSubmit={onSubmit} className="mt-6 flex flex-col gap-4">
        <div className="flex flex-col gap-1.5"><Label htmlFor="email">Email</Label><Input id="email" name="email" type="email" autoComplete="email" required /></div>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <Button type="submit" disabled={busy}>{busy ? "Sending…" : "Send me a link"}</Button>
      </form>
      <p className="mt-4 text-sm text-muted">
        <Link href="/sign-in" className="font-semibold text-teal underline">Back to sign in</Link>
      </p>
    </Card>
  );
}
