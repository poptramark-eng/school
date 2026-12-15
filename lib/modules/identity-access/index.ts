/**
 * Public API for the Identity & Access domain module.
 *
 * Keep this surface small. Other modules should depend on these contracts,
 * never on the module's internal persistence or infrastructure adapters.
 */
export {
  hasPermission,
  resolveAccessContext
} from "./domain/access.ts";

export type {
  AccessScope,
  AccessPermission,
  AccessOverride,
  AccessMembership,
  AccessUser,
  ActiveAccessContext
} from "./domain/access.ts";
