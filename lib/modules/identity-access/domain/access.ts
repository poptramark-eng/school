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
  council: {
    id?: string;
    name?: string;
    slug?: string;
    timezone?: string;
    status: "ACTIVE" | "INACTIVE" | "SUSPENDED" | "PENDING";
  } | null;
  school: {
    id?: string;
    name?: string;
    status: "ACTIVE" | "INACTIVE" | "SUSPENDED" | "PENDING";
  } | null;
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

  const matches = user.memberships.filter(
    (candidate) =>
      isMembershipInScope(candidate, requestedScope) &&
      isMembershipActive(candidate, now)
  );

  // The current physical schema does not yet enforce one membership per user
  // and organisation. Do not choose an arbitrary row if the data is ambiguous.
  if (matches.length !== 1) return null;
  const membership = matches[0];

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
 * A DENY always wins over an ALLOW. Any resource-specific override makes the
 * permission unavailable until a resource-scope matcher is implemented; this
 * prevents a scoped DENY from being accidentally bypassed by a broader role grant.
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

  if (context.membership.overrides.some(
    (override) => override.permission.code === permissionCode && override.resourceScope !== null
  )) return false;
  if (relevantOverrides.some((override) => override.effect === "DENY")) return false;
  if (relevantOverrides.some((override) => override.effect === "ALLOW")) return true;
  return context.permissions.has(permissionCode);
}
