"use client";
import { useActionState, useState } from "react";
import type { AccessLevel, Role } from "@tecler/platform";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import type { ActionState } from "./actions";

export interface StaffFormProps {
  action: (state: ActionState, form: FormData) => Promise<ActionState>;
  isNew: boolean;
  roles: { id: Role; label: string; description: string; limits: { discountMaxPct: number; refundMax: number } }[];
  departments: { id: string; name: string }[];
  branches: { id: string; name: string }[];
  modules: { id: string; name: string; levels: Partial<Record<AccessLevel, string>>; defaults: Partial<Record<Role, AccessLevel>> }[];
  canGrantAllBranches: boolean;
  initial?: {
    role: Role;
    departmentId: string;
    jobTitle: string;
    phone: string;
    allBranches: boolean;
    branchIds: string[];
    overrides: Record<string, AccessLevel>;
    discountMaxPct: string;
    refundMax: string;
    active: boolean;
    hasPin: boolean;
  };
}

const LEVEL_LABEL: Record<AccessLevel, string> = { none: "No access", read: "View only", user: "User", manager: "Manager", admin: "Administrator" };
const select = "min-h-11 w-full rounded-lg border border-line bg-white px-3 text-sm";

export function StaffForm(p: StaffFormProps) {
  const [state, formAction, pending] = useActionState(p.action, {});
  const [role, setRole] = useState<Role>(p.initial?.role ?? "cashier");
  const [allBranches, setAllBranches] = useState(p.initial?.allBranches ?? false);
  const preset = p.roles.find((r) => r.id === role);
  const levelOf = (m: StaffFormProps["modules"][number]) => (role === "owner" ? "admin" : (m.defaults[role] ?? "none"));

  return (
    <form action={formAction} className="flex flex-col gap-8">
      {p.isNew && (
        <fieldset className="grid gap-4 sm:grid-cols-3">
          <legend className="mb-3 font-display text-lg font-bold">Login</legend>
          <div className="flex flex-col gap-1.5"><Label htmlFor="name">Full name</Label><Input id="name" name="name" required autoComplete="off" /></div>
          <div className="flex flex-col gap-1.5"><Label htmlFor="email">Email</Label><Input id="email" name="email" type="email" required autoComplete="off" /></div>
          <div className="flex flex-col gap-1.5"><Label htmlFor="password">Temporary password</Label><Input id="password" name="password" type="text" minLength={8} required autoComplete="new-password" /><p className="text-xs text-muted">Share it with them; they can change it after signing in.</p></div>
        </fieldset>
      )}

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-3 font-display text-lg font-bold">Role</legend>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {p.roles.map((r) => (
            <label key={r.id} className="flex cursor-pointer gap-3 rounded-xl border border-line bg-white p-4 has-[:checked]:border-teal has-[:checked]:ring-2 has-[:checked]:ring-teal/20">
              <input type="radio" name="role" value={r.id} checked={role === r.id} onChange={() => setRole(r.id)} className="mt-1 accent-teal" />
              <span><span className="block font-semibold">{r.label}</span><span className="text-sm text-muted">{r.description}</span></span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-3">
        <legend className="mb-3 font-display text-lg font-bold">Work details</legend>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="departmentId">Department</Label>
          <select id="departmentId" name="departmentId" defaultValue={p.initial?.departmentId ?? ""} className={select}>
            <option value="">None</option>
            {p.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-1.5"><Label htmlFor="jobTitle">Job title</Label><Input id="jobTitle" name="jobTitle" defaultValue={p.initial?.jobTitle} placeholder="Cashier, Storekeeper..." /></div>
        <div className="flex flex-col gap-1.5"><Label htmlFor="phone">Phone</Label><Input id="phone" name="phone" type="tel" defaultValue={p.initial?.phone} placeholder="07XX XXX XXX" /></div>
      </fieldset>

      {role !== "owner" && (
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-3 font-display text-lg font-bold">Branches</legend>
          {p.canGrantAllBranches && (
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="allBranches" checked={allBranches} onChange={(e) => setAllBranches(e.target.checked)} className="size-4 accent-teal" />All branches, including new ones</label>
          )}
          {!allBranches && (
            <div className="flex flex-wrap gap-2">
              {p.branches.map((b) => (
                <label key={b.id} className="flex min-h-10 items-center gap-2 rounded-lg border border-line bg-white px-3 text-sm has-[:checked]:border-teal">
                  <input type="checkbox" name="branchIds" value={b.id} defaultChecked={p.initial ? p.initial.branchIds.includes(b.id) : p.branches.length === 1} className="size-4 accent-teal" />{b.name}
                </label>
              ))}
            </div>
          )}
        </fieldset>
      )}

      {role !== "owner" && (
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-1 font-display text-lg font-bold">Access rights</legend>
          <p className="text-sm text-muted">Each app follows the role unless you pick something else for this person.</p>
          <div className="overflow-x-auto rounded-xl border border-line bg-white">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="border-b border-line text-muted"><tr><th className="p-3">App</th><th className="p-3">Access</th><th className="p-3">What it allows</th></tr></thead>
              <tbody>
                {p.modules.map((m) => (
                  <AccessRow key={`${m.id}-${role}`} m={m} roleLevel={levelOf(m)} initial={p.initial?.overrides[m.id]} />
                ))}
              </tbody>
            </table>
          </div>
        </fieldset>
      )}

      {role !== "owner" && (
        <fieldset className="grid gap-4 sm:grid-cols-3">
          <legend className="mb-3 font-display text-lg font-bold">Till</legend>
          <div className="flex flex-col gap-1.5"><Label htmlFor="pin">{p.initial?.hasPin ? "New till PIN (leave blank to keep)" : "Till PIN"}</Label><Input id="pin" name="pin" inputMode="numeric" pattern="\d{4,6}" maxLength={6} placeholder="4 to 6 digits" autoComplete="off" /></div>
          <div className="flex flex-col gap-1.5"><Label htmlFor="discountMaxPct">Max discount without approval (%)</Label><Input id="discountMaxPct" name="discountMaxPct" type="number" min={0} max={100} step="0.5" defaultValue={p.initial?.discountMaxPct} placeholder={`Role default: ${preset?.limits.discountMaxPct ?? 0}%`} /></div>
          <div className="flex flex-col gap-1.5"><Label htmlFor="refundMax">Max refund without approval (KES)</Label><Input id="refundMax" name="refundMax" type="number" min={0} step="1" defaultValue={p.initial?.refundMax} placeholder={`Role default: ${(preset?.limits.refundMax ?? 0).toLocaleString("en-KE")}`} /></div>
        </fieldset>
      )}

      {!p.isNew && role !== "owner" && (
        <label className="flex items-center gap-2 text-sm">
          <input type="hidden" name="active" value="off" />
          <input type="checkbox" name="active" value="on" defaultChecked={p.initial?.active ?? true} className="size-4 accent-teal" />Active (untick to block sign-in without deleting their history)
        </label>
      )}

      <div className="flex items-center gap-4">
        <Button type="submit" size="lg" disabled={pending}>{pending ? "Saving..." : p.isNew ? "Add user" : "Save changes"}</Button>
        {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
        {state.ok && <p role="status" className="text-sm text-teal">{state.ok}</p>}
      </div>
    </form>
  );
}

function AccessRow({ m, roleLevel, initial }: { m: StaffFormProps["modules"][number]; roleLevel: AccessLevel; initial?: AccessLevel }) {
  const [value, setValue] = useState<string>(initial ?? "default");
  const shown = (value === "default" ? roleLevel : value) as AccessLevel;
  const levels = (["none", "read", "user", "manager", "admin"] as AccessLevel[]).filter((l) => l === "none" || m.levels[l]);
  return (
    <tr className="border-b border-line last:border-0">
      <td className="p-3 font-medium">{m.name}</td>
      <td className="p-3">
        <select name={`access.${m.id}`} value={value} onChange={(e) => setValue(e.target.value)} aria-label={`${m.name} access`} className={select}>
          <option value="default">Role default ({LEVEL_LABEL[roleLevel]})</option>
          {levels.map((l) => <option key={l} value={l}>{LEVEL_LABEL[l]}</option>)}
        </select>
      </td>
      <td className="p-3 text-muted">{shown === "none" ? "Can't open this app" : m.levels[shown] ?? LEVEL_LABEL[shown]}</td>
    </tr>
  );
}
