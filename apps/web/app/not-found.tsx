import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh items-center p-6">
      <div className="mx-auto flex max-w-lg flex-col gap-4 rounded-2xl border border-line bg-white p-6">
        <h1 className="font-display text-2xl font-bold">Page not found</h1>
        <p className="text-muted">This page doesn&apos;t exist, or the link is wrong.</p>
        <div><Button asChild><Link href="/">Go to the home page</Link></Button></div>
      </div>
    </main>
  );
}
