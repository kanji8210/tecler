"use client";
import { useState } from "react";
import { MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { explainAuthError, safeAuth } from "@/lib/auth-errors";

/** Reminds a shop owner to confirm their email, with a way to send the link again. */
export function VerifyEmailBanner({ email }: { email: string }) {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const [problem, setProblem] = useState("");

  async function resend() {
    setState("sending");
    const { error } = await safeAuth(authClient.sendVerificationEmail({ email, callbackURL: "/app" }));
    setProblem(error ? explainAuthError(error) : "");
    setState(error ? "failed" : "sent");
  }

  return (
    <div role="status" className="mb-6 flex flex-col gap-3 rounded-2xl border border-amber/60 bg-amber/10 p-4 sm:flex-row sm:items-center">
      <MailCheck aria-hidden="true" className="shrink-0 text-teal-deep" size={22} />
      <p className="flex-1 text-sm">
        <span className="font-semibold">Confirm your email.</span> We sent a link to {email}. It lets you reset your password if you ever forget it.
        {state === "sent" && " A new link is on its way."}
        {state === "failed" && ` ${problem}`}
      </p>
      <Button size="sm" variant="outline" onClick={resend} disabled={state === "sending" || state === "sent"}>
        {state === "sending" ? "Sending…" : "Send the link again"}
      </Button>
    </div>
  );
}
