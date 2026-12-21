"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import { explainAuthError, safeAuth } from "@/lib/auth-errors";

export default function ResetPassword() {
  const router = useRouter();
  // The email link lands here with ?token=…, or ?error=INVALID_TOKEN when it's expired or used.
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setToken(q.get("error") ? null : q.get("token"));
  }, []);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const newPassword = String(f.get("password"));
    if (newPassword !== String(f.get("confirm"))) return setError("The two passwords are different.");
    setBusy(true);
    setError("");
    const { error } = await safeAuth(authClient.resetPassword({ newPassword, token: token! }));
    setBusy(false);
    if (error) return setError(explainAuthError(error, "Could not change your password. Ask for a new link."));
    setDone(true);
    setTimeout(() => router.push("/sign-in"), 2500);
  }

  if (token === undefined) return null;

  if (token === null) {
    return (
      <Card>
        <h1 className="font-display text-2xl font-bold">This link has expired</h1>
        <p className="mt-2 text-muted">Reset links work once, for one hour. Ask for a new one.</p>
        <Button className="mt-6" asChild><Link href="/forgot-password">Send me a new link</Link></Button>
      </Card>
    );
  }

  if (done) {
    return (
      <Card>
        <h1 className="font-display text-2xl font-bold">Password changed</h1>
        <p className="mt-2 text-muted">Sign in with your new password. Taking you there now.</p>
      </Card>
    );
  }

  return (
    <Card>
      <h1 className="font-display text-2xl font-bold">Choose a new password</h1>
      <form onSubmit={onSubmit} className="mt-6 flex flex-col gap-4">
        <div className="flex flex-col gap-1.5"><Label htmlFor="password">New password</Label><Input id="password" name="password" type="password" minLength={8} maxLength={128} autoComplete="new-password" aria-describedby="password-hint" required /><p id="password-hint" className="text-xs text-muted">At least 8 characters.</p></div>
        <div className="flex flex-col gap-1.5"><Label htmlFor="confirm">Type it again</Label><Input id="confirm" name="confirm" type="password" minLength={8} autoComplete="new-password" required /></div>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save new password"}</Button>
      </form>
    </Card>
  );
}
