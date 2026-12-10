"use client";
import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

export function SignOut() {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={async () => {
        await authClient.signOut();
        router.push("/sign-in");
      }}
      className="flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm text-white/80 hover:bg-white/10"
    >
      <LogOut size={16} aria-hidden="true" /> Sign out
    </button>
  );
}
