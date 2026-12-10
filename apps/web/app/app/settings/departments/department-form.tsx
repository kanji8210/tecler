"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { createDepartmentAction } from "../actions";

const select = "min-h-11 w-full rounded-lg border border-line bg-white px-3 text-sm";

export function DepartmentForm({ departments, people }: { departments: { id: string; name: string }[]; people: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(createDepartmentAction, {});
  return (
    <form action={action} className="grid items-end gap-4 sm:grid-cols-4">
      <div className="flex flex-col gap-1.5"><Label htmlFor="name">Name</Label><Input id="name" name="name" required placeholder="Butchery, Night shift..." /></div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="parentId">Part of</Label>
        <select id="parentId" name="parentId" className={select}><option value="">Top level</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="managerUserId">Manager</Label>
        <select id="managerUserId" name="managerUserId" className={select}><option value="">None</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      </div>
      <Button type="submit" disabled={pending}>{pending ? "Adding..." : "Add department"}</Button>
      {state.error && <p role="alert" className="text-sm text-red-700 sm:col-span-4">{state.error}</p>}
      {state.ok && <p role="status" className="text-sm text-teal sm:col-span-4">{state.ok}</p>}
    </form>
  );
}
