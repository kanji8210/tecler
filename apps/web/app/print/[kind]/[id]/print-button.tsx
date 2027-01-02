"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { originalPrinted } from "./actions";

/** Opens the browser's print dialog, which also offers "Save as PDF". `original`: a signed invoice whose first print has to be recorded. */
export function PrintButton({ original }: { original?: string }) {
  const router = useRouter();
  useEffect(() => {
    if (!original) return;
    // Also fires for the browser's own Print menu.
    const done = () => void originalPrinted(original).then(() => router.refresh(), () => {});
    window.addEventListener("afterprint", done, { once: true });
    return () => window.removeEventListener("afterprint", done);
  }, [original, router]);
  return <Button size="sm" onClick={() => window.print()}><Printer size={16} /> Print or save PDF</Button>;
}
