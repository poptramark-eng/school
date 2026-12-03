export type AccessScope =
  | { type: "PLATFORM" }
  | { type: "COUNCIL"; councilId: string }
  | { type: "SCHOOL"; schoolId: string };

export type AccessPermission = {
  code: string;
};

export type AccessOverride = {
  permission: AccessPermission;
  effect: "ALLOW" | "DENY";
  resourceScope: unknown | null;
};

export type AccessMembership = {
  id: string;
  scope: "PLATFORM" | "COUNCIL" | "SCHOOL";
  councilId: string | null;
  schoolId: string | null;
  status: "INVITED" | "ACTIVE" | "SUSPENDED" | "REVOKED" | "EXPIRED";
  startsAt: Date | null;
  endsAt: Date | null;
  council: { status: "ACTIVE" | "INACTIVE" | "SUSPENDED" | "PENDING" } | null;
  school: { status: "ACTIVE" | "INACTIVE" | "SUSPENDED" | "PENDING" } | null;
  roles: Array<{ permissions: AccessPermission[] }>;
  overrides: AccessOverride[];
};

export type AccessUser = {
  id: string;
  status: "ACTIVE" | "INACTIVE" | "SUSPENDED" | "PENDING";
  memberships: AccessMembership[];
};

export type ActiveAccessContext = {
  userId: string;
  membership: AccessMembership;
  scope: AccessScope;
  permissions: ReadonlySet<string>;
};

function isMembershipInScope(membership: AccessMembership, scope: AccessScope): boolean {
  if (scope.type !== membership.scope) return false;

  switch (scope.type) {
    case "PLATFORM":
      return membership.councilId === null && membership.schoolId === null;
    case "COUNCIL":
      return membership.councilId === scope.councilId && membership.schoolId === null;
    case "SCHOOL":
      return membership.schoolId === scope.schoolId && membership.councilId === null;
  }
}

function isMembershipActive(membership: AccessMembership, now: Date): boolean {
  if (membership.status !== "ACTIVE") return false;
  if (membership.startsAt && membership.startsAt.getTime() > now.getTime()) return false;
  if (membership.endsAt && membership.endsAt.getTime() <= now.getTime()) return false;

  if (membership.scope === "PLATFORM") {
    return membership.councilId === null && membership.schoolId === null;
  }
  if (membership.scope === "COUNCIL") {
    return membership.councilId !== null &&
      membership.schoolId === null &&
      membership.council?.status === "ACTIVE";
  }
  return membership.scope === "SCHOOL" &&
    membership.schoolId !== null &&
    membership.councilId === null &&
    membership.school?.status === "ACTIVE";
}

/**
 * Resolve one exact organisation context. This function deliberately fails closed:
 * inactive users, invalid scope shapes, inactive organisations and expired memberships
 * never produce an access context.
 */
export function resolveAccessContext(
  user: AccessUser,
  requestedScope: AccessScope,
  now = new Date()
): ActiveAccessContext | null {
  if (user.status !== "ACTIVE") return null;

  const membership = user.memberships.find(
    (candidate) =>
      isMembershipInScope(candidate, requestedScope) &&
      isMembershipActive(candidate, now)
  );

  if (!membership) return null;

  const permissions = new Set(
    membership.roles.flatMap((role) => role.permissions.map((permission) => permission.code))
  );

  return {
    userId: user.id,
    membership,
    scope: requestedScope,
    permissions
  };
}

/**
 * Global overrides (resourceScope = null) are evaluated after role grants.
 * A DENY always wins over an ALLOW. Resource-specific overrides are intentionally
 * ignored until a resource-scope matcher is implemented for the target resource.
 */
export function hasPermission(
  context: ActiveAccessContext,
  permissionCode: string
): boolean {
  const relevantOverrides = context.membership.overrides.filter(
    (override) =>
      override.permission.code === permissionCode &&
      override.resourceScope === null
  );

  if (relevantOverrides.some((override) => override.effect === "DENY")) return false;
  if (relevantOverrides.some((override) => override.effect === "ALLOW")) return true;
  return context.permissions.has(permissionCode);
}
