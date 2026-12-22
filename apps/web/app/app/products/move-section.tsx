"use client";
import { useActionState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { reportFailedCall } from "@/lib/action-errors";
import { moveToSectionAction, type FormState } from "./actions";

/** Wraps the product table so ticked rows can be moved into a section in one go. */
export function MoveToSection({ sections, children }: { sections: { id: string; name: string }[]; children: ReactNode }) {
  const [state, action, pending] = useActionState<FormState, FormData>(reportFailedCall(moveToSectionAction), {});
  return (
    <form action={action} className="flex flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
        <label htmlFor="targetSection" className="text-sm font-medium">Move ticked products to</label>
        <select id="targetSection" name="targetSection" required defaultValue="" className="min-h-9 rounded-lg border border-line bg-white px-3 text-sm">
          <option value="" disabled>Choose a section</option>
          {sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          <option value="none">No section</option>
        </select>
        <Button type="submit" variant="outline" size="sm" disabled={pending}>{pending ? "Moving..." : "Move"}</Button>
        {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
        {state.ok && <p role="status" className="text-sm text-teal">{state.message}</p>}
      </div>
      {children}
    </form>
  );
}
