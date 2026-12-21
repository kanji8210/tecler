"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import { explainAuthError, safeAuth } from "@/lib/auth-errors";

export default function SignIn() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    const { error } = await safeAuth(authClient.signIn.email({ email: String(f.get("email")), password: String(f.get("password")) }));
    setBusy(false);
    if (error) return setError(explainAuthError(error, "Could not sign in. Try again."));
    // A till whose sign-in expired sends people back to it.
    const next = new URLSearchParams(window.location.search).get("next");
    router.push(next && /^\/[a-z~]/i.test(next) && !next.startsWith("//") ? next : "/app");
  }

  return (
    <Card>
      <h1 className="font-display text-2xl font-bold">Sign in</h1>
      <form onSubmit={onSubmit} className="mt-6 flex flex-col gap-4">
        <div className="flex flex-col gap-1.5"><Label htmlFor="email">Email</Label><Input id="email" name="email" type="email" autoComplete="email" required /></div>
        <div className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between">
            <Label htmlFor="password">Password</Label>
            <Link href="/forgot-password" className="text-sm font-semibold text-teal underline">Forgot password?</Link>
          </div>
          <Input id="password" name="password" type="password" autoComplete="current-password" required /></div>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <Button type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</Button>
      </form>
      <p className="mt-4 text-sm text-muted">New to TECLER? <Link href="/sign-up" className="font-semibold text-teal underline">Create your shop</Link></p>
    </Card>
  );
}
