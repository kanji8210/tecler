import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements, adminAc, ownerAc, memberAc } from "better-auth/plugins/organization/access";

/**
 * Better Auth roles: only decide who may manage the organization record itself.
 * Day-to-day rights (selling, stock, settings) come from the module registry:
 * role defaults plus the owner's per-user overrides (see @tecler/platform).
 */
export const ac = createAccessControl({ ...defaultStatements });

export const roles = {
  owner: ac.newRole({ ...ownerAc.statements }),
  manager: ac.newRole({ ...adminAc.statements }),
  supervisor: ac.newRole({ ...memberAc.statements }),
  cashier: ac.newRole({ ...memberAc.statements }),
  stock_clerk: ac.newRole({ ...memberAc.statements }),
  accountant: ac.newRole({ ...memberAc.statements }),
};
