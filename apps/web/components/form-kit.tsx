"use client";
import { startTransition, useActionState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { reportFailedCall } from "@/lib/action-errors";
import { cn } from "@/lib/utils";

export interface ActionState { error?: string; ok?: string }
export type FormAction = (state: ActionState, form: FormData) => Promise<ActionState>;

export const selectClass = "min-h-11 w-full rounded-lg border border-line bg-white px-3 text-sm";

/** A server-action form with an error and success line, laid out as a grid. A failed save keeps what was typed. */
export function ActionForm({ action, submit, pendingLabel = "Saving…", children, className, resetOnOk = true }: {
  action: FormAction;
  submit: string;
  pendingLabel?: string;
  children: ReactNode;
  className?: string;
  resetOnOk?: boolean;
}) {
  // `saves` goes up with each success and remounts the form empty; an error leaves it as it is.
  const [{ state, saves }, formAction, pending] = useActionState(
    async (prev: { state: ActionState; saves: number }, form: FormData) => {
      const next = await reportFailedCall(action)(prev.state, form);
      return { state: next, saves: prev.saves + (next.ok ? 1 : 0) };
    },
    { state: {}, saves: 0 },
  );
  return (
    <form
      action={formAction}
      // React empties a form after its action runs, even when it failed. Submitting by hand avoids that.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => formAction(data));
      }}
      key={resetOnOk ? saves : "form"}
      className={cn("grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4", className)}
    >
      {children}
      <div className="flex items-end"><Button type="submit" disabled={pending} className="w-full">{pending ? pendingLabel : submit}</Button></div>
      {state.error && <p role="alert" className="col-span-full text-sm text-red-700">{state.error}</p>}
      {state.ok && <p role="status" className="col-span-full text-sm text-teal">{state.ok}</p>}
    </form>
  );
}

export function Field({ label, name, className, ...props }: { label: string; name: string; className?: string } & React.ComponentProps<"input">) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} {...props} />
    </div>
  );
}

export function SelectField({ label, name, options, className, placeholder, defaultValue, required }: {
  label: string;
  name: string;
  options: { value: string; label: string }[];
  className?: string;
  placeholder?: string;
  defaultValue?: string;
  required?: boolean;
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={name}>{label}</Label>
      <select id={name} name={name} defaultValue={defaultValue} required={required} className={selectClass}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );
}

/** A small form with one button, e.g. "Mark as sent". */
export function ButtonForm({ action, label, hidden, variant = "outline", confirm, showOk = false }: {
  action: FormAction;
  label: string;
  hidden: Record<string, string>;
  variant?: "primary" | "outline" | "accent" | "ghost";
  confirm?: string;
  /** Show the action's success line under the button. */
  showOk?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} onSubmit={(e) => { if (confirm && !window.confirm(confirm)) e.preventDefault(); }} className="inline-flex flex-col gap-1">
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <Button type="submit" size="sm" variant={variant} disabled={pending}>{pending ? "…" : label}</Button>
      {state.error && <span role="alert" className="text-xs text-red-700">{state.error}</span>}
      {showOk && state.ok && <span role="status" className="text-xs text-teal">{state.ok}</span>}
    </form>
  );
}
