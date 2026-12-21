import Link from "next/link";
import type { ReactNode } from "react";
import { Wordmark } from "@/components/wordmark";
import { SignOut } from "@/components/sign-out";
import { eq, getDb, member, sql } from "@tecler/db";
import { requireSuperAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const admin = await requireSuperAdmin();
  const [own] = await getDb().select({ n: sql<number>`count(*)::int` }).from(member).where(eq(member.userId, admin.id));
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 bg-teal-deep px-4 py-3 text-white sm:px-6">
        <div className="flex items-center gap-3">
          <Link href="/admin" aria-label="Platform admin"><Wordmark size={22} light /></Link>
          <span className="rounded-full bg-amber px-2.5 py-0.5 text-xs font-bold text-teal-deep">Platform admin</span>
        </div>
        <div className="flex items-center gap-4 text-sm">
          <span className="hidden text-white/70 sm:inline">{admin.email}</span>
          {own?.n ? <Link href="/app" className="underline">My shop</Link> : <Link href="/onboarding" className="underline">Create a test shop</Link>}
          <SignOut />
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
    </div>
  );
}
