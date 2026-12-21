"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import { explainAuthError, safeAuth } from "@/lib/auth-errors";

export default function SignUp() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    const { error } = await safeAuth(authClient.signUp.email({
      name: String(f.get("name")),
      email: String(f.get("email")),
      password: String(f.get("password")),
      // Where the "Confirm my email" link lands.
      callbackURL: "/app",
    }));
    setBusy(false);
    if (error) return setError(explainAuthError(error, "Could not create your account. Try again."));
    router.push("/onboarding");
  }

  return (
    <Card>
      <h1 className="font-display text-2xl font-bold">Create your account</h1>
      <p className="mt-1 text-sm text-muted">14 days free. No card needed.</p>
      <form onSubmit={onSubmit} className="mt-6 flex flex-col gap-4">
        <div className="flex flex-col gap-1.5"><Label htmlFor="name">Your name</Label><Input id="name" name="name" autoComplete="name" required /></div>
        <div className="flex flex-col gap-1.5"><Label htmlFor="email">Email</Label><Input id="email" name="email" type="email" autoComplete="email" required /></div>
        <div className="flex flex-col gap-1.5"><Label htmlFor="password">Password</Label><Input id="password" name="password" type="password" minLength={8} maxLength={128} autoComplete="new-password" aria-describedby="password-hint" required /><p id="password-hint" className="text-xs text-muted">At least 8 characters.</p></div>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <Button type="submit" disabled={busy}>{busy ? "Creating…" : "Continue"}</Button>
      </form>
      <p className="mt-4 text-sm text-muted">Already have an account? <Link href="/sign-in" className="font-semibold text-teal underline">Sign in</Link></p>
    </Card>
  );
}
