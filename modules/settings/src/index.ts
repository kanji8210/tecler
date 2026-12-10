import { ACCESS_LEVELS, ROLES, defineModule, type AccessLevel, type Role } from "@tecler/platform";
import { z } from "zod";

export * from "./rules";

/**
 * Settings: users, departments, branches, access rights and the audit log.
 * A core module, always on. Modelled on Odoo's Settings > Users & Companies.
 */
export const settingsModule = defineModule({
  id: "settings",
  name: "Settings",
  description: "Users, departments, branches, access rights and the audit log.",
  minPlan: "duka",
  core: true,
  levels: {
    manager: "Manage staff and departments in their own branches",
    admin: "Everything, including KRA/eTIMS, payment keys and billing",
  },
  defaults: { manager: "manager" },
  permissions: {
    "settings.users": "manager",
    "settings.departments": "manager",
    "settings.audit": "manager",
    "settings.branches": "admin",
    "settings.company": "admin",
    "settings.billing": "admin",
    "settings.integrations": "admin",
  },
  nav: [
    { label: "Users", href: "/app/settings/users", icon: "Users", minLevel: "manager" },
    { label: "Departments", href: "/app/settings/departments", icon: "Network", minLevel: "manager" },
    { label: "Integrations", href: "/app/settings/integrations", icon: "Plug", minLevel: "admin" },
    { label: "Audit log", href: "/app/settings/audit", icon: "ScrollText", minLevel: "manager" },
  ],
});

const role = z.enum(ROLES as [Role, ...Role[]]);
const level = z.enum(ACCESS_LEVELS as [AccessLevel, ...AccessLevel[]]);
const optionalText = z.string().trim().max(120).optional().nullable().transform((v) => (v ? v : null));

export const pinSchema = z.string().regex(/^\d{4,6}$/, "PIN must be 4 to 6 digits");

/** Everything the owner can set on a person in the user screen. */
export const staffInput = z.object({
  role,
  departmentId: z.string().uuid().optional().nullable().or(z.literal("").transform(() => null)),
  jobTitle: optionalText,
  phone: optionalText,
  pin: pinSchema.optional().nullable().or(z.literal("").transform(() => null)),
  allBranches: z.boolean().default(false),
  branchIds: z.array(z.string().uuid()).default([]),
  /** Per-module level; leave a module out to use the role default. */
  overrides: z.record(z.string(), level).default({}),
  discountMaxPct: z.coerce.number().min(0).max(100).optional().nullable(),
  refundMax: z.coerce.number().min(0).optional().nullable(),
  active: z.boolean().default(true),
});
export type StaffInput = z.infer<typeof staffInput>;

export const newUserInput = z.object({
  name: z.string().trim().min(2, "Enter the person's name").max(120),
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  password: z.string().min(8, "Temporary password must be at least 8 characters"),
});

export const departmentInput = z.object({
  name: z.string().trim().min(2, "Enter a department name").max(80),
  parentId: z.string().uuid().optional().nullable().or(z.literal("").transform(() => null)),
  managerUserId: z.string().optional().nullable().transform((v) => v || null),
});

export const DEFAULT_DEPARTMENTS = ["Management", "Sales floor", "Stores", "Accounts"];
