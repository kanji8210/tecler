import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements, adminAc, ownerAc, memberAc } from "better-auth/plugins/organization/access";

/** Shop roles. Fine-grained module permissions live in each module's manifest. */
export const ac = createAccessControl({ ...defaultStatements });

export const owner = ac.newRole({ ...ownerAc.statements });
export const admin = ac.newRole({ ...adminAc.statements });
export const manager = ac.newRole({ ...memberAc.statements });
export const cashier = ac.newRole({ ...memberAc.statements });

export const roles = { owner, admin, manager, cashier };
