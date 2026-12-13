"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { addSectionAction, renameSectionAction, type SectionState } from "./actions";

export function AddSectionForm() {
  const [state, action, pending] = useActionState<SectionState, FormData>(addSectionAction, {});
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <div className="flex min-w-56 flex-1 flex-col gap-1.5">
        <Label htmlFor="section-name">New section</Label>
        <Input id="section-name" name="name" required maxLength={60} placeholder="Butchery, Electronics, Stationery..." />
      </div>
      <Button type="submit" disabled={pending}>{pending ? "Adding..." : "Add section"}</Button>
      {state.error && <p role="alert" className="w-full text-sm text-red-700">{state.error}</p>}
      {state.ok && <p role="status" className="w-full text-sm text-teal">{state.ok}</p>}
    </form>
  );
}

export function RenameSectionForm({ id, name }: { id: string; name: string }) {
  const [state, action, pending] = useActionState<SectionState, FormData>(renameSectionAction.bind(null, id), {});
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <label htmlFor={`rename-${id}`} className="sr-only">Name of {name}</label>
      <Input id={`rename-${id}`} name="name" defaultValue={name} required maxLength={60} className="min-h-9 max-w-64" />
      <Button type="submit" variant="outline" size="sm" disabled={pending}>{pending ? "Saving..." : "Rename"}</Button>
      {state.error && <p role="alert" className="w-full text-xs text-red-700">{state.error}</p>}
    </form>
  );
}
