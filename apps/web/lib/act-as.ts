import type { Role } from "@tecler/platform";

/**
 * Working as a lower role. An owner covering the floor can work as a supervisor,
 * a supervisor covering a till can work as a cashier or stock clerk, and so on down.
 * While switched, the person gets exactly that role's default access and limits
 * (never more than their own), and everything they do is still recorded under
 * their own name. Switching back is one click.
 */
export const SWITCHABLE: Record<Role, Role[]> = {
  owner: ["manager", "supervisor", "cashier", "stock_clerk", "accountant"],
  manager: ["supervisor", "cashier", "stock_clerk"],
  supervisor: ["cashier", "stock_clerk"],
  cashier: [],
  stock_clerk: [],
  accountant: [],
};

export const ACT_AS_COOKIE = "tecler-act-as";

/** The role to work as, if the cookie asks for one this person may take; otherwise null. */
export function actingRole(realRole: Role, requested: string | undefined | null): Role | null {
  if (!requested) return null;
  return (SWITCHABLE[realRole] as string[]).includes(requested) ? (requested as Role) : null;
}

/** Where a role starts its day. */
export const homeFor = (role: Role) => (role === "cashier" ? "/till" : "/app");
