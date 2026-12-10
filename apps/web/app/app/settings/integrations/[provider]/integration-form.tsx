"use client";
import { useActionState, useTransition, useState } from "react";
import type { IntegrationField } from "@tecler/payments";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import type { ActionState } from "../../actions";

const select = "min-h-11 w-full rounded-lg border border-line bg-white px-3 text-sm";

export function IntegrationForm(p: {
  fields: IntegrationField[];
  config: Record<string, string>;
  secretsSet: Record<string, string>;
  enabled: boolean;
  testable: boolean;
  save: (s: ActionState, f: FormData) => Promise<ActionState>;
  test: () => Promise<ActionState>;
}) {
  const [state, action, pending] = useActionState(p.save, {});
  const [testing, startTest] = useTransition();
  const [testResult, setTestResult] = useState<ActionState>({});
  return (
    <form action={action} className="flex flex-col gap-5">
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" name="enabled" defaultChecked={p.enabled} className="size-4 accent-teal" /> Use this integration
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        {p.fields.map((f) => (
          <div key={f.key} className="flex flex-col gap-1.5">
            <Label htmlFor={f.key}>{f.label}{f.required ? "" : " (optional)"}</Label>
            {f.type === "select" ? (
              <select id={f.key} name={`f.${f.key}`} defaultValue={p.config[f.key] ?? f.options?.[0]?.value} className={select}>
                {f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            ) : (
              <Input
                id={f.key}
                name={`f.${f.key}`}
                type={f.type === "secret" ? "password" : "text"}
                autoComplete="off"
                defaultValue={f.type === "secret" ? "" : p.config[f.key]}
                placeholder={f.type === "secret" ? (p.secretsSet[f.key] ? `Saved ${p.secretsSet[f.key]}. Leave blank to keep` : "Paste here") : f.placeholder}
              />
            )}
            {f.help && <p className="text-xs text-muted">{f.help}</p>}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>{pending ? "Saving..." : "Save"}</Button>
        {p.testable && (
          <Button type="button" variant="outline" disabled={testing} onClick={() => startTest(async () => setTestResult(await p.test()))}>
            {testing ? "Testing..." : "Test connection"}
          </Button>
        )}
      </div>
      {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
      {state.ok && <p role="status" className="text-sm text-teal">{state.ok}</p>}
      {testResult.error && <p role="alert" className="text-sm text-red-700">{testResult.error}</p>}
      {testResult.ok && <p role="status" className="text-sm text-teal">{testResult.ok}</p>}
    </form>
  );
}
