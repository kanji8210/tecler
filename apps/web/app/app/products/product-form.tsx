"use client";
import { startTransition, useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { Camera } from "lucide-react";
import { CameraScanner, cameraScanSupported } from "@/components/camera-scanner";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { reportFailedCall } from "@/lib/action-errors";
import { cn } from "@/lib/utils";
import { addProduct, type FormState } from "./actions";

const TAX_OPTIONS = [
  ["B", "B · VAT 16%"],
  ["E", "E · VAT 8%"],
  ["A", "A · Exempt"],
  ["C", "C · Zero rated"],
  ["D", "D · Non-VAT"],
];

const addProductSafely = reportFailedCall(addProduct);

export function ProductForm({ sections }: { sections: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(addProductSafely, {});
  const form = useRef<HTMLFormElement>(null);
  const errors = state.fields ?? {};

  useEffect(() => {
    if (state.ok) form.current?.reset();
    else if (state.fields) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [state]);

  const invalid = (name: keyof typeof errors) =>
    errors[name] ? { "aria-invalid": true, "aria-describedby": `${name}-error`, className: "border-red-600" } : {};
  const select = (name: keyof typeof errors) => ({ ...invalid(name), className: cn("min-h-11 rounded-lg border border-line bg-white px-3 text-sm", errors[name] && "border-red-600") });

  return (
    <form
      ref={form}
      action={action}
      // React empties a form after its action runs. Submit by hand so a failed save keeps what was typed.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3"
    >
      <Field name="name" label="Product name" error={errors.name} className="sm:col-span-2"><Input id="name" name="name" required {...invalid("name")} /></Field>
      <BarcodeField error={errors.barcode} />
      <Field name="unitPrice" label="Selling price (KES, incl. VAT)" error={errors.unitPrice}><Input id="unitPrice" name="unitPrice" type="number" step="0.01" min="0" required {...invalid("unitPrice")} /></Field>
      <Field name="costPrice" label="Cost price (KES)" error={errors.costPrice}><Input id="costPrice" name="costPrice" type="number" step="0.01" min="0" {...invalid("costPrice")} /></Field>
      <Field name="taxType" label="KRA tax type" error={errors.taxType}>
        <select id="taxType" name="taxType" defaultValue="B" {...select("taxType")}>
          {TAX_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </Field>
      <Field name="sectionId" label="Section" error={errors.sectionId}>
        <select id="sectionId" name="sectionId" defaultValue="" {...select("sectionId")}>
          <option value="">No section</option>
          {sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </Field>
      <Field name="unit" label="Unit" error={errors.unit}><Input id="unit" name="unit" defaultValue="pc" {...invalid("unit")} /></Field>
      <Field name="openingStock" label="Opening stock" error={errors.openingStock}><Input id="openingStock" name="openingStock" type="number" step="0.001" min="0" defaultValue="0" {...invalid("openingStock")} /></Field>
      <Field name="reorderLevel" label="Alert me below" error={errors.reorderLevel}><Input id="reorderLevel" name="reorderLevel" type="number" step="1" min="0" placeholder="e.g. 5" {...invalid("reorderLevel")} /></Field>
      <div className="self-end"><Button type="submit" disabled={pending} className="w-full">{pending ? "Saving…" : "Add product"}</Button></div>
      {state.error && !pending && (
        <div role="alert" className="col-span-full rounded-lg bg-red-50 p-3 text-sm text-red-800">
          <p className="font-semibold">Product not added</p>
          <p>{state.error}</p>
        </div>
      )}
      {state.ok && !pending && <p role="status" className="col-span-full text-sm text-teal">Product added.</p>}
    </form>
  );
}

function Field({ name, label, error, className, children }: { name: string; label: string; error?: string; className?: string; children: ReactNode }) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={name}>{label}</Label>
      {children}
      {error && <p id={`${name}-error`} className="text-xs text-red-700">{error}</p>}
    </div>
  );
}

/** Barcode box that a USB scanner types into, with a camera button on phones that can read barcodes. */
function BarcodeField({ error }: { error?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [camera, setCamera] = useState(false);
  const [canCamera, setCanCamera] = useState(false);
  useEffect(() => setCanCamera(cameraScanSupported()), []);
  return (
    <Field name="barcode" label="Barcode" error={error}>
      <div className="flex gap-2">
        <Input
          id="barcode" name="barcode" ref={ref} inputMode="numeric" placeholder="Scan or type"
          {...(error ? { "aria-invalid": true, "aria-describedby": "barcode-error", className: "border-red-600" } : {})}
          // A scanner presses Enter after the code; don't let that submit the form half filled.
          onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
        />
        {canCamera && <Button type="button" variant="outline" onClick={() => setCamera(true)} aria-label="Read barcode with camera"><Camera size={18} aria-hidden="true" /></Button>}
      </div>
      {camera && <CameraScanner onCode={(code) => { if (ref.current) ref.current.value = code; setCamera(false); }} onClose={() => setCamera(false)} />}
    </Field>
  );
}
