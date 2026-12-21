"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { Wordmark } from "@/components/wordmark";
import { authClient } from "@/lib/auth-client";
import { explainAuthError, safeAuth } from "@/lib/auth-errors";

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 40) + "-" + Math.random().toString(36).slice(2, 6);

export default function Onboarding() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = String(new FormData(e.currentTarget).get("shop"));
    setBusy(true);
    setError("");
    const { data, error } = await safeAuth(authClient.organization.create({ name, slug: slugify(name) }));
    if (error || !data) {
      setBusy(false);
      return setError(explainAuthError(error, "Could not create your shop. Try again."));
    }
    await authClient.organization.setActive({ organizationId: data.id });
    // Next: set this device up as a till (sync, install, offline). It links on to the back office.
    router.push("/till/setup");
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-8 p-6">
      <span className="self-center"><Wordmark size={32} /></span>
      <Card>
        <h1 className="font-display text-2xl font-bold">Name your shop</h1>
        <p className="mt-1 text-sm text-muted">You can add branches, staff and your KRA PIN next.</p>
        <form onSubmit={onSubmit} className="mt-6 flex flex-col gap-4">
          <div className="flex flex-col gap-1.5"><Label htmlFor="shop">Shop or business name</Label><Input id="shop" name="shop" required placeholder="e.g. Mama Njeri Mini-Mart" /></div>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <Button type="submit" disabled={busy}>{busy ? "Setting up…" : "Create shop"}</Button>
        </form>
      </Card>
    </main>
  );
}
