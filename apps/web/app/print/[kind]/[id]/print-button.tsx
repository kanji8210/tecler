"use client";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Opens the browser's print dialog, which also offers "Save as PDF". */
export function PrintButton() {
  return <Button size="sm" onClick={() => window.print()}><Printer size={16} /> Print or save PDF</Button>;
}
