import type { ReactNode } from "react";
import Link from "next/link";
import { Wordmark } from "@/components/wordmark";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-8 p-6">
      <Link href="/" className="self-center"><Wordmark size={32} /></Link>
      {children}
    </main>
  );
}
