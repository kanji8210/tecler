import { atLeast, type AccessLevel, type Role } from "@tecler/platform";

/** The person making a change in the user screen. */
export interface Actor {
  userId: string;
  role: Role;
  /** The actor's own level per module. */
  levels: Record<string, AccessLevel>;
  branchIds: string[];
  allBranches: boolean;
}

export interface Change {
  /** Target's current role, or undefined when adding a new user. */
  currentRole?: Role;
  newRole: Role;
  overrides: Record<string, AccessLevel>;
  allBranches: boolean;
  branchIds: string[];
  deactivating: boolean;
  /** Active owners in the shop right now, including the target if they are one. */
  activeOwners: number;
}

/**
 * Who may grant what. Owners may do anything except leave the shop without an owner.
 * Managers may manage staff in their own branches, below themselves:
 * no owners, no rights above their own, no branches they don't work in.
 */
export function checkChange(actor: Actor, c: Change): string | null {
  const losingOwner = c.currentRole === "owner" && (c.newRole !== "owner" || c.deactivating);
  if (losingOwner && c.activeOwners <= 1) return "A shop needs at least one active owner. Add another owner first.";

  if (actor.role === "owner") return null;
  if (!atLeast(actor.levels.settings, "manager")) return "You don't have permission to manage users.";
  if (c.currentRole === "owner") return "Only an owner can change an owner.";
  if (c.newRole === "owner" || c.newRole === "manager") return "Only an owner can make someone an owner or a manager.";
  for (const [moduleId, lvl] of Object.entries(c.overrides)) {
    if (!atLeast(actor.levels[moduleId], lvl)) return `You can't give more access in ${moduleId} than you have yourself.`;
  }
  if (!actor.allBranches) {
    if (c.allBranches) return "Only an owner can give access to all branches.";
    const mine = new Set(actor.branchIds);
    if (c.branchIds.some((b) => !mine.has(b))) return "You can only assign branches you work in.";
  }
  return null;
}
